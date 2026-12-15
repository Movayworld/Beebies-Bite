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
Deno.serve(async request=>{
 if(request.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  const auth=request.headers.get("Authorization");if(!auth)return json(401,{error:"Sign in required"});
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});const {data:{user}}=await userClient.auth.getUser();if(!user)return json(401,{error:"Sign in required"});
  const db=createClient(url,service,{auth:{persistSession:false}});const {data:profile}=await db.from("profiles").select("role,is_active").eq("id",user.id).maybeSingle();
  if(!profile?.is_active||!["owner","admin"].includes(profile.role))return json(403,{error:"Owner/admin access required"});
  const {reservationId,status,internalNotes,reservationDate,reservationTime}=await request.json();const {data:row,error}=await db.from("table_reservations").select("status,reference,customer_name,customer_phone,customer_email,reservation_date,reservation_time,guest_count").eq("id",reservationId).single();if(error)throw error;
  if(status&&!["pending","confirmed","declined","rescheduled","completed","cancelled"].includes(status))return json(422,{error:"Unsupported reservation status"});const dateChanged=typeof reservationDate==="string"&&reservationDate&&reservationDate!==row.reservation_date,timeChanged=typeof reservationTime==="string"&&reservationTime&&reservationTime!==row.reservation_time,nextStatus=dateChanged||timeChanged?"rescheduled":status;
  const saved=await userClient.rpc("update_reservation_secure",{p_reservation_id:reservationId,p_status:nextStatus||status||null,p_reservation_date:typeof reservationDate==="string"&&reservationDate?reservationDate:null,p_reservation_time:typeof reservationTime==="string"&&reservationTime?reservationTime:null,p_internal_notes:typeof internalNotes==="string"?internalNotes.slice(0,2000):null});if(saved.error)throw saved.error;
  const rescheduled=nextStatus==="rescheduled"&&(nextStatus!==row.status||dateChanged||timeChanged);if(nextStatus&&nextStatus!==row.status||rescheduled)await db.from("audit_logs").insert({actor_id:user.id,action:"reservation_updated",entity_type:"reservation",entity_id:reservationId,details:{old_status:row.status,new_status:nextStatus||row.status,reservation_date:reservationDate||row.reservation_date,reservation_time:reservationTime||row.reservation_time}});const template=rescheduled?"reservation_rescheduled":nextStatus&&nextStatus!==row.status?nextStatus==="confirmed"?"reservation_confirmed":nextStatus==="declined"?"reservation_declined":"":"";if(template)await sendTemplate({event:template,reservationId,customerName:row.customer_name,customerPhone:row.customer_phone,customerEmail:row.customer_email,reservationDate:reservationDate||row.reservation_date,reservationTime:reservationTime||row.reservation_time,guestCount:String(row.guest_count)});
  return json(200,{reservationId,status:nextStatus||row.status});
 }catch(error){const reason=error instanceof Error?error.message:"unknown";console.error("Reservation update failed",reason);const publicError=/date and time|enough seats|not configured/i.test(reason)?reason:"Reservation could not be updated";return json(400,{error:publicError})}
});
