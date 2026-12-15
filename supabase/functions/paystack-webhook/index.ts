import { createClient } from "npm:@supabase/supabase-js@2";


const hex=(bytes:Uint8Array)=>[...bytes].map(value=>value.toString(16).padStart(2,"0")).join("");
async function hmac(secret:string,message:Uint8Array){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-512"},false,["sign"]);return hex(new Uint8Array(await crypto.subtle.sign("HMAC",key,message)));}
function safeEqual(a:string,b:string){if(a.length!==b.length)return false;let difference=0;for(let i=0;i<a.length;i++)difference|=a.charCodeAt(i)^b.charCodeAt(i);return difference===0;}
async function verifySignature(raw:Uint8Array,newHeader:string|null,legacyHeader:string|null,secrets:string[],legacySecret:string|null){
  if(newHeader){
    let timestamp:number|null=null;const signatures:string[]=[];
    for(const part of newHeader.split(",")){const index=part.indexOf("=");if(index<0)continue;const name=part.slice(0,index).trim(),value=part.slice(index+1).trim();
      if(name==="t"){if(timestamp!==null||!/^\d+$/.test(value))return false;timestamp=Number(value)}
      if(name==="v1"){const separator=value.indexOf(":");if(separator>0&&/^[0-9a-f]{128}$/.test(value.slice(separator+1)))signatures.push(value.slice(separator+1))}
    }
    const now=Math.floor(Date.now()/1000);if(timestamp===null||Math.abs(now-timestamp)>300||!signatures.length)return false;
    const prefix=new TextEncoder().encode(`${timestamp}.`),signed=new Uint8Array(prefix.length+raw.length);signed.set(prefix);signed.set(raw,prefix.length);
    for(const secret of secrets.filter(Boolean)){const expected=await hmac(secret,signed);if(signatures.some(signature=>safeEqual(signature,expected)))return true}
  }
  if(legacyHeader&&legacySecret&&/^[0-9a-f]{128}$/.test(legacyHeader))return safeEqual(legacyHeader,await hmac(legacySecret,raw));
  return false;
}
const response=(status:number,body:string)=>new Response(body,{status,headers:{"Content-Type":"text/plain; charset=utf-8"}});

async function providerKey(db:any,provider:string){
  const envKey=Deno.env.get(provider.toUpperCase()+"_API_KEY");if(envKey)return envKey;
  const {data:secret,error}=await db.from("integration_secrets").select("ciphertext,nonce,auth_tag").eq("provider",provider).maybeSingle();
  if(error)throw error;const master=Deno.env.get("INTEGRATION_ENCRYPTION_KEY");if(!secret||!master)return null;
  const bytes=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("raw",bytes(master),{name:"AES-GCM"},false,["decrypt"]);
  const cipher=new Uint8Array([...bytes(secret.ciphertext),...bytes(secret.auth_tag)]);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(secret.nonce)},key,cipher);
  return new TextDecoder().decode(plain);
}
async function sendTemplate(args:any){
  const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!service)throw new Error("Notification service is not configured.");
  const db=createClient(url,service,{auth:{persistSession:false}});
  const {data:templates,error}=await db.from("notification_templates").select("channel,subject,body").eq("template_key",args.event).eq("is_enabled",true);
  if(error)throw error;
  const vars:Record<string,string>={customer_name:args.customerName||"there",order_number:args.orderNumber||"",order_total:args.orderTotal||"",order_status:args.orderStatus||"",delivery_fee:"GH₵40.00",review_url:args.reviewUrl||"",unsubscribe_url:args.unsubscribeUrl||"",tracking_url:args.trackingUrl||"",reservation_date:args.reservationDate||"",reservation_time:args.reservationTime||"",guest_count:args.guestCount||"",restaurant_name:"Beebies Bites"};
  const escape=(value:string)=>value.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
  const fill=(value:string,html=false)=>value.replace(/{{([a-z_]+)}}/g,(_,key)=>html?escape(vars[key]||""):vars[key]||"");
  const eventKey=args.event.startsWith("reservation")?"reservation":args.event.includes("cancel")?"cancellation":args.event.includes("delivered")||args.event.includes("delivery_completed")?"delivery_completed":args.event.includes("courier_assignment")?"courier_assignment":args.event.includes("payment")?"payment":"new_order";
  const isAdmin=args.event.endsWith("_admin");
  const recipientsResult=isAdmin?await db.from("admin_notification_recipients").select("phone,email,events").eq("is_active",true):null;
  for(const template of templates||[]){
    const targets=isAdmin?(recipientsResult?.data||[]).filter((row:any)=>row.events?.[eventKey]).map((row:any)=>template.channel==="sms"?row.phone:row.email).filter(Boolean):template.channel==="sms"?(args.customerPhone?[args.customerPhone]:[]):(args.customerEmail?[args.customerEmail]:[]);
    for(const recipient of [...new Set(targets)]){
      const idempotency=`${template.channel}:${args.event}:${args.orderId||args.reservationId||recipient}:${recipient}`;
      const {data:existing}=await db.from("notification_logs").select("id,status").eq("idempotency_key",idempotency).maybeSingle();
      if(existing&&existing.status!=="failed")continue;
      let logId=existing?.id;
      if(logId)await db.from("notification_logs").update({status:"queued",error:null}).eq("id",logId);
      else{const saved=await db.from("notification_logs").insert({channel:template.channel,recipient,purpose:args.event,order_id:args.orderId||null,reservation_id:args.reservationId||null,provider:template.channel==="sms"?"sailup":"resend",idempotency_key:idempotency,status:"queued"}).select("id").single();if(saved.error)continue;logId=saved.data.id}
      try{
        const provider=template.channel==="sms"?"sailup":"resend",apiKey=await providerKey(db,provider);if(!apiKey)throw new Error(provider+" API key is not configured.");
        const {data:integration}=await db.from("integration_settings").select("public_settings").eq("provider",provider).maybeSingle();let response:Response;
        if(provider==="sailup"){
          const sender=Deno.env.get("SAILUP_SENDER_ID")||integration?.public_settings?.sender_id;if(!sender)throw new Error("Approved Sailup sender ID is not configured.");
          response=await fetch("https://api.sailup.io/v1/sms/",{method:"POST",headers:{Authorization:`Bearer ${apiKey}`,"Content-Type":"application/json"},body:JSON.stringify({from:sender,to:[recipient],body:fill(template.body)})});
        }else{
          const senderEmail=integration?.public_settings?.sender_email,from=Deno.env.get("RESEND_FROM_EMAIL")||(senderEmail?`${integration?.public_settings?.sender_name||"Beebies Bites"} <${senderEmail}>`:"");if(!from)throw new Error("Verified Resend sender email is not configured.");
          response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${apiKey}`,"Content-Type":"application/json","Idempotency-Key":idempotency},body:JSON.stringify({from,to:[recipient],subject:fill(template.subject||"Beebies Bites update"),html:fill(template.body,true)})});
        }
        const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.message||payload.error||provider+" rejected the message.");
        await db.from("notification_logs").update({status:template.channel==="sms"?(payload.messages?.[0]?.status||"queued"):"sent",provider_message_id:payload.id||payload.messages?.[0]?.id||null}).eq("id",logId);
      }catch(error){const reason=error instanceof Error?error.message:"Notification provider failed.";await db.from("notification_logs").update({status:"failed",error:reason}).eq("id",logId);console.error("Notification delivery failed",reason)}
    }
  }
}
Deno.serve(async request=>{
  if(request.method!=="POST")return response(405,"Method not allowed");
  const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!service)return response(503,"Webhook is not configured");
  const raw=new Uint8Array(await request.arrayBuffer());
  const valid=await verifySignature(raw,request.headers.get("paystack-signature"),request.headers.get("x-paystack-signature"),[Deno.env.get("PAYSTACK_WEBHOOK_SECRET")||"",Deno.env.get("PAYSTACK_WEBHOOK_SECRET_PREVIOUS")||""],Deno.env.get("PAYSTACK_SECRET_KEY"));
  if(!valid)return response(401,"Invalid signature");
  let event:Record<string,unknown>;
  try{event=JSON.parse(new TextDecoder().decode(raw))}catch{return response(400,"Invalid JSON")}
  if(event.event==="ping")return response(200,"ok");
  const payload=(event.data&&typeof event.data==="object"?event.data:{}) as Record<string,unknown>;
  const eventId=String(payload.id||payload.reference||await hmac("paystack-event-id",raw));
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const record={provider:"paystack",event_id:eventId,event_type:String(event.event||"unknown"),payload:{reference:payload.reference||null,status:payload.status||null}};
  const {data:inserted,error:insertError}=await admin.from("provider_webhook_events").insert(record).select("id").maybeSingle();
  if(insertError?.code!=="23505"){if(insertError)return response(500,"Could not store webhook event")}
  if(!inserted){
    const {data:existing,error}=await admin.from("provider_webhook_events").select("processed_at,error").eq("provider","paystack").eq("event_id",eventId).maybeSingle();
    if(error)return response(500,"Could not inspect webhook event");
    if(existing?.processed_at||!existing?.error)return response(200,"Already received");
    await admin.from("provider_webhook_events").update({error:null}).eq("provider","paystack").eq("event_id",eventId);
  }
  try{
    if(event.event==="charge.success"&&typeof payload.reference==="string"){
      const {data:payment,error}=await admin.from("payments").select("id,amount_pesewas,currency").eq("reference",payload.reference).maybeSingle();
      if(error)throw error;
      if(payment&&payload.currency===payment.currency&&Number(payload.amount)===payment.amount_pesewas){
        const {error:settlementError}=await admin.rpc("settle_paystack_payment",{p_reference:payload.reference,p_transaction_id:String(payload.id),p_channel:String(payload.channel||"")});
        if(settlementError)throw settlementError;
        const {data:order}=await admin.from("payments").select("order_id,orders(reference,customer_name,customer_phone,customer_email,total_pesewas)").eq("reference",payload.reference).maybeSingle();const details=order?.orders;if(details){const args={orderId:order.order_id,customerName:details.customer_name,customerPhone:details.customer_phone,customerEmail:details.customer_email,orderNumber:details.reference,orderTotal:"GH₵"+(details.total_pesewas/100).toFixed(2)};await Promise.allSettled([sendTemplate({event:"payment_received",...args}),sendTemplate({event:"payment_received_admin",...args})])}
      }else if(payment){
        await admin.from("provider_webhook_events").update({processed_at:new Date().toISOString(),error:"Currency or amount did not match the saved transaction."}).eq("provider","paystack").eq("event_id",eventId);
        return response(200,"Mismatch recorded for review");
      }
    }else if(event.event==="charge.failed"&&typeof payload.reference==="string"){
      const {data:failedPayment,error}=await admin.from("payments").update({status:"failed",raw_response:{status:"failed"}}).eq("reference",payload.reference).eq("status","pending").select("order_id").maybeSingle();
      if(error)throw error;
      if(failedPayment?.order_id)await admin.from("coupon_redemptions").update({status:"released",reserved_until:null}).eq("order_id",failedPayment.order_id).eq("status","reserved");
    }
    const {error:finishError}=await admin.from("provider_webhook_events").update({processed_at:new Date().toISOString(),error:null}).eq("provider","paystack").eq("event_id",eventId);
    if(finishError)throw finishError;
    return response(200,"ok");
  }catch(error){
    const reason=error instanceof Error?error.message:"Unexpected processing error";
    await admin.from("provider_webhook_events").update({error:reason}).eq("provider","paystack").eq("event_id",eventId);
    console.error("Paystack webhook processing failed",reason);
    return response(500,"Webhook processing failed");
  }
});
