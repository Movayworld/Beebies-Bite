import { createClient } from "npm:@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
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
Deno.serve(async request=>{if(request.method==="OPTIONS")return new Response("ok",{headers:cors});if(request.method!=="POST")return json(405,{error:"Method not allowed"});try{
 const body=await request.json();const name=String(body.customer_name||"").trim(),phone=String(body.customer_phone||"").trim(),email=String(body.customer_email||"").trim(),date=String(body.reservation_date||""),time=String(body.reservation_time||""),guests=Number(body.guest_count),area=String(body.dining_area||"Indoor Dining");const requested=new Date(date+"T12:00:00Z"),today=new Date();today.setUTCHours(0,0,0,0);const latest=new Date(today);latest.setUTCDate(latest.getUTCDate()+180);
 if(name.length<2||name.length>120||phone.length<7||phone.length>30||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(requested.getTime())||requested<today||requested>latest||!time||!Number.isInteger(guests)||guests<1||guests>20||!["Indoor Dining","Outdoor Dining"].includes(area)||email&&!/^\S+@\S+\.\S+$/.test(email))return json(422,{error:"Check your name, phone, date, time, guest count and dining area."});
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)return json(503,{error:"Reservation service is not configured."});const db=createClient(url,key,{auth:{persistSession:false}});
 const reference="BK-"+crypto.randomUUID().replaceAll("-","").slice(0,10).toUpperCase();const {data,error}=await db.rpc("create_reservation_secure",{p_reference:reference,p_customer_name:name,p_customer_phone:phone,p_customer_email:email,p_reservation_date:date,p_reservation_time:time,p_guest_count:guests,p_dining_area:area,p_special_request:String(body.special_request||"").trim().slice(0,1000)});if(error)throw error;const reservation=Array.isArray(data)?data[0]:data;if(!reservation?.id||!reservation?.reference)throw new Error("Reservation service returned no booking reference.");
 await db.from("reservation_status_history").insert({reservation_id:reservation.id,new_status:"pending",note:"Reservation submitted by customer"});
 try{const message={reservationId:reservation.id,customerName:name,customerPhone:phone,customerEmail:email,reservationDate:date,reservationTime:time,guestCount:String(guests)};await Promise.allSettled([sendTemplate({event:"reservation_received",...message}),sendTemplate({event:"reservation_received_admin",...message})])}catch(notificationError){console.error("Reservation notification failed",notificationError instanceof Error?notificationError.message:"unknown")}
 return json(201,{reservationId:reservation.id,reference:reservation.reference,status:"pending"});
}catch(error){const reason=error instanceof Error?error.message:"unknown";console.error("Reservation creation failed",reason);const publicError=/not available|just filled|another time/i.test(reason)?reason:"The reservation could not be saved. Please try again.";return json(400,{error:publicError})}});
