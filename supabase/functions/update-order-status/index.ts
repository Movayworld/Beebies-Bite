import { createClient } from "npm:@supabase/supabase-js@2";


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
async function sendEmailDirect(args:{to:string;subject:string;html:string;idempotencyKey:string;purpose:string;}){
 const db=adminClient(),inserted=await db.from("notification_logs").insert({channel:"email",recipient:args.to,purpose:args.purpose,provider:"resend",idempotency_key:args.idempotencyKey,status:"queued"}).select("id").single();
 if(inserted.error){if(inserted.error.code==="23505")return {status:"already_sent"};throw inserted.error}
 try{const apiKey=await providerKey(db,"resend"),{data:settings}=await db.from("integration_settings").select("public_settings").eq("provider","resend").maybeSingle(),email=settings?.public_settings?.sender_email,from=Deno.env.get("RESEND_FROM_EMAIL")||(email?`${settings?.public_settings?.sender_name||"Beebies Bites"} <${email}>`:"");if(!apiKey)throw new Error("Resend API key is not configured");if(!from)throw new Error("Verified sender email is not configured");const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json","Idempotency-Key":args.idempotencyKey},body:JSON.stringify({from,to:[args.to],subject:args.subject,html:args.html})}),payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.message||payload.error||"Resend rejected the email");await db.from("notification_logs").update({status:"sent",provider_message_id:payload.id||null}).eq("id",inserted.data.id);return {status:"sent",id:payload.id||null}}
 catch(error){const message=error instanceof Error?error.message:"Email delivery failed";await db.from("notification_logs").update({status:"failed",error:message}).eq("id",inserted.data.id);return {status:"failed",error:message}}
}
async function sendTemplate(args:{event:string;orderId?:string;reservationId?:string;customerName?:string;customerPhone?:string;customerEmail?:string;orderNumber?:string;orderTotal?:string;orderStatus?:string;reservationDate?:string;reservationTime?:string;guestCount?:string;reviewUrl?:string;unsubscribeUrl?:string;trackingUrl?:string;forceRecipient?:string;forceChannel?:"email"|"sms";dedupeKey?:string;}){
 const db=adminClient();const {data:template}=await db.from("notification_templates").select("*").eq("template_key",args.event).eq("is_enabled",true);
 const vars:Record<string,string>={customer_name:args.customerName||"there",order_number:args.orderNumber||"",order_total:args.orderTotal||"",order_status:args.orderStatus||"",delivery_fee:"GH₵40.00",review_url:args.reviewUrl||"",unsubscribe_url:args.unsubscribeUrl||"",tracking_url:args.trackingUrl||"",reservation_date:args.reservationDate||"",reservation_time:args.reservationTime||"",guest_count:args.guestCount||"",restaurant_name:"Beebies Bites"};
 const htmlEscape=(value:string)=>value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]!));const replace=(input:string,html=false)=>input.replace(/{{([a-z_]+)}}/g,(_,key)=>html?htmlEscape(vars[key]||""):vars[key]||"");const results=[] as Record<string,unknown>[];
 for(const t of template||[]){
  const eventKey=args.event.startsWith("reservation")?"reservation":args.event.includes("cancel")?"cancellation":args.event.includes("delivered")||args.event.includes("delivery_completed")?"delivery_completed":args.event.includes("courier_assignment")?"courier_assignment":args.event.includes("payment")?"payment":"new_order";
  const customerEvent=args.event.startsWith("reservation")||args.event.startsWith("order_")||args.event.startsWith("payment_")||args.event==="courier_assignment",adminTemplate=args.event.endsWith("_admin");
  if(args.forceChannel&&t.channel!==args.forceChannel)continue;
  const allAdminRecipients=adminTemplate?await db.from("admin_notification_recipients").select("phone,email,events").eq("is_active",true):null;
  const targets=args.forceRecipient?[args.forceRecipient]:adminTemplate?(allAdminRecipients?.data||[]).filter(r=>r.events?.[eventKey]).map(r=>t.channel==="sms"?r.phone:r.email).filter(Boolean):t.channel==="sms"?customerEvent&&args.customerPhone?[args.customerPhone]:[]:customerEvent&&args.customerEmail?[args.customerEmail]:[];
  for(const recipient of [...new Set(targets)]){
   const idempotency=`${t.channel}:${args.event}:${args.dedupeKey||args.orderId||args.reservationId||recipient}:${recipient}`;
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

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async request=>{if(request.method==="OPTIONS")return new Response("ok",{headers:cors});if(request.method!=="POST")return json(405,{error:"Method not allowed"});try{
 const auth=request.headers.get("Authorization");if(!auth)return json(401,{error:"Sign in required"});const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});const {data:{user}}=await userClient.auth.getUser();if(!user)return json(401,{error:"Sign in required"});const db=createClient(url,service,{auth:{persistSession:false}});const {data:profile}=await db.from("profiles").select("role,is_active").eq("id",user.id).maybeSingle();if(!profile?.is_active||!(["owner","admin"].includes(profile.role)))return json(403,{error:"This account cannot update orders"});
 const {orderId,status,note,cancellationReason}=await request.json();const allowed=["new","confirmed","received","preparing","ready","ready_for_collection","out_for_delivery","delivered","cancelled"];if(!allowed.includes(status))return json(422,{error:"Unsupported order status"});const {data:order,error}=await db.from("orders").select("status,reference,customer_name,customer_phone,customer_email,total_pesewas,fulfilment_type").eq("id",orderId).single();if(error)throw error;
 const patch:Record<string,unknown>={status};if(status==="cancelled")patch.cancellation_reason=String(cancellationReason||note||"").slice(0,500);if(status==="delivered")patch.delivered_at=new Date().toISOString();const saved=await db.from("orders").update(patch).eq("id",orderId).select("id").single();if(saved.error)throw saved.error;await db.from("audit_logs").insert({actor_id:user.id,action:"order_status_updated",entity_type:"order",entity_id:orderId,details:{old_status:order.status,new_status:status,note:String(note||"").slice(0,500)}});
 const event=status==="confirmed"||status==="received"?"order_confirmed":status==="preparing"?"order_preparing":status==="ready_for_collection"||status==="ready"?"order_ready":status==="out_for_delivery"?"order_dispatched":status==="delivered"?"order_delivered":status==="cancelled"?"order_cancelled":"order_confirmed";
 const site=(Deno.env.get("PUBLIC_SITE_URL")||"https://beebies-bite.giddelessel.workers.dev").replace(/\/$/,"");
 const {data:assignment}=status==="out_for_delivery"?await db.from("delivery_assignments").select("tracking_token").eq("order_id",orderId).maybeSingle():{data:null};
 const reviewUrl=status==="delivered"?`${site}/?review=${encodeURIComponent(order.reference)}#review`:"";
 const trackingUrl=assignment?.tracking_token?`${site}/track.html?token=${encodeURIComponent(assignment.tracking_token)}`:"";
 const args={orderId,customerName:order.customer_name,customerPhone:order.customer_phone,customerEmail:order.customer_email,orderNumber:order.reference,orderTotal:"GH₵"+(order.total_pesewas/100).toFixed(2),orderStatus:status,reviewUrl,trackingUrl};
 const messages=[sendTemplate({event,...args})];
 if(status==="cancelled")messages.push(sendTemplate({event:"order_cancelled_admin",...args}));
 if(status==="delivered")messages.push(sendTemplate({event:"delivery_completed_admin",...args}));
 await Promise.allSettled(messages);
 return json(200,{orderId,status});
}catch(error){console.error("Order update failed",error instanceof Error?error.message:"unknown");return json(400,{error:"Order status could not be updated."})}});
