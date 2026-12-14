import { createClient } from "npm:@supabase/supabase-js@2";

const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
const adminClient=()=>createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
async function providerKey(db:ReturnType<typeof adminClient>,provider:string){
 const env=Deno.env.get(provider.toUpperCase()+"_API_KEY");if(env)return env;
 const [{data:row},{data:secret}]=await Promise.all([db.from("integration_settings").select("status,public_settings").eq("provider",provider).maybeSingle(),db.from("integration_secrets").select("ciphertext,nonce,auth_tag").eq("provider",provider).maybeSingle()]);
 if(!secret||!Deno.env.get("INTEGRATION_ENCRYPTION_KEY"))return null;
 const raw=Uint8Array.from(atob(Deno.env.get("INTEGRATION_ENCRYPTION_KEY")!),c=>c.charCodeAt(0));
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
 const cipher=Uint8Array.from(atob(secret.ciphertext+secret.auth_tag),c=>c.charCodeAt(0));
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:Uint8Array.from(atob(secret.nonce),c=>c.charCodeAt(0))},key,cipher);
 return new TextDecoder().decode(plain);
}
export async function sendTemplate(args:{event:string;orderId?:string;reservationId?:string;customerName?:string;customerPhone?:string;customerEmail?:string;orderNumber?:string;orderTotal?:string;orderStatus?:string;reservationDate?:string;reservationTime?:string;guestCount?:string;forceRecipient?:string;}){
 const db=adminClient();const {data:template}=await db.from("notification_templates").select("*").eq("template_key",args.event).eq("is_enabled",true);
 const vars:Record<string,string>={customer_name:args.customerName||"there",order_number:args.orderNumber||"",order_total:args.orderTotal||"",order_status:args.orderStatus||"",delivery_fee:"GH₵50.00",reservation_date:args.reservationDate||"",reservation_time:args.reservationTime||"",guest_count:args.guestCount||"",restaurant_name:"Beebies Bites"};
 const htmlEscape=(value:string)=>value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]!));const replace=(input:string,html=false)=>input.replace(/{{([a-z_]+)}}/g,(_,key)=>html?htmlEscape(vars[key]||""):vars[key]||"");const results=[] as Record<string,unknown>[];
 for(const t of template||[]){
  const allAdminRecipients=t.channel==="sms"?await db.from("admin_notification_recipients").select("phone,events").eq("is_active",true):null;
  const eventKey=args.event.startsWith("reservation")?"reservation":args.event.includes("cancel")?"cancellation":args.event.includes("delivered")||args.event.includes("delivery_completed")?"delivery_completed":args.event.includes("courier_assignment")?"courier_assignment":args.event.includes("payment")?"payment":"new_order";
  const customerEvent=args.event.startsWith("reservation")||args.event.startsWith("order_")||args.event.startsWith("payment_")||args.event==="courier_assignment";
  const adminTemplate=args.event.endsWith("_admin"),targets=args.forceRecipient?[args.forceRecipient]:t.channel==="sms"?adminTemplate?(allAdminRecipients?.data||[]).filter(r=>r.events?.[eventKey]).map(r=>r.phone):customerEvent&&args.customerPhone?[args.customerPhone]:[]:customerEvent&&args.customerEmail?[args.customerEmail]:[];
  for(const recipient of [...new Set(targets)]){
   const idempotency=`${t.channel}:${args.event}:${args.orderId||args.reservationId||"event"}:${recipient}`;
   const {data:existing}=await db.from("notification_logs").select("id,status").eq("idempotency_key",idempotency).maybeSingle();if(existing&&existing.status!=="failed"){results.push({channel:t.channel,recipient,status:existing.status});continue}
   let logId=existing?.id;if(existing){await db.from("notification_logs").update({status:"queued",error:null}).eq("id",logId!)}else{const inserted=await db.from("notification_logs").insert({channel:t.channel,recipient,purpose:args.event,order_id:args.orderId||null,reservation_id:args.reservationId||null,provider:t.channel==="sms"?"sailup":"resend",idempotency_key:idempotency,status:"queued"}).select("id").single();if(inserted.error)continue;logId=inserted.data.id}
   try{
    const provider=t.channel==="sms"?"sailup":"resend",apiKey=await providerKey(db,provider);if(!apiKey)throw new Error(provider+" API key is not configured");
    const {data:integration}=await db.from("integration_settings").select("public_settings").eq("provider",provider).maybeSingle();let response:Response;
    if(provider==="sailup"){const sender=Deno.env.get("SAILUP_SENDER_ID")||integration?.public_settings?.sender_id;if(!sender)throw new Error("Configure an approved Sailup sender ID");response=await fetch("https://api.sailup.io/v1/sms/",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({from:sender,to:[recipient],body:replace(t.body)})})}
    else {const email=integration?.public_settings?.sender_email,from=Deno.env.get("RESEND_FROM_EMAIL")||(email?`${integration?.public_settings?.sender_name||"Beebies Bites"} <${email}>`:"");if(!from)throw new Error("Configure a verified Resend sender email");response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json","Idempotency-Key":idempotency},body:JSON.stringify({from,to:[recipient],subject:replace(t.subject||"Beebies Bites update"),html:replace(t.body,true)})})}
    const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.message||payload.error||provider+" rejected the message");
    const acceptedStatus=t.channel==="sms"?(payload.messages?.[0]?.status||"queued"):"sent";await db.from("notification_logs").update({status:acceptedStatus,provider_message_id:payload.id||payload.messages?.[0]?.id||null}).eq("id",logId!);results.push({channel:t.channel,recipient,status:acceptedStatus});
   }catch(error){const message=error instanceof Error?error.message:"Provider error";await db.from("notification_logs").update({status:"failed",error:message}).eq("id",logId!);results.push({channel:t.channel,recipient,status:"failed",error:message})}
  }
 }
 return results;
}
export { adminClient, json };
