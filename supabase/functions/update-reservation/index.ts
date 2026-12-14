import { createClient } from "npm:@supabase/supabase-js@2";
import { sendTemplate } from "../_shared/notifications.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async request=>{
 if(request.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  const auth=request.headers.get("Authorization");if(!auth)return json(401,{error:"Sign in required"});
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});const {data:{user}}=await userClient.auth.getUser();if(!user)return json(401,{error:"Sign in required"});
  const db=createClient(url,service,{auth:{persistSession:false}});const {data:profile}=await db.from("profiles").select("role,is_active").eq("id",user.id).maybeSingle();
  if(!profile?.is_active||!["owner","admin"].includes(profile.role))return json(403,{error:"Owner/admin access required"});
  const {reservationId,status,internalNotes,reservationDate,reservationTime}=await request.json();const {data:row,error}=await db.from("table_reservations").select("status,reference,customer_name,customer_phone,customer_email,reservation_date,reservation_time,guest_count").eq("id",reservationId).single();if(error)throw error;
  if(status&&!["confirmed","declined","rescheduled","completed","cancelled"].includes(status))return json(422,{error:"Unsupported reservation status"});const dateChanged=typeof reservationDate==="string"&&reservationDate&&reservationDate!==row.reservation_date,timeChanged=typeof reservationTime==="string"&&reservationTime&&reservationTime!==row.reservation_time,nextStatus=dateChanged||timeChanged?"rescheduled":status;
  const update:Record<string,unknown>={};if(nextStatus)update.status=nextStatus;if(typeof internalNotes==="string")update.internal_notes=internalNotes.slice(0,2000);if(typeof reservationDate==="string"&&reservationDate)update.reservation_date=reservationDate;if(typeof reservationTime==="string"&&reservationTime)update.reservation_time=reservationTime;
  if(Object.keys(update).length){const saved=await userClient.from("table_reservations").update(update).eq("id",reservationId).select("id").single();if(saved.error)throw saved.error}
  const rescheduled=nextStatus==="rescheduled"&&(nextStatus!==row.status||dateChanged||timeChanged);if(nextStatus&&nextStatus!==row.status||rescheduled)await db.from("audit_logs").insert({actor_id:user.id,action:"reservation_updated",entity_type:"reservation",entity_id:reservationId,details:{old_status:row.status,new_status:nextStatus||row.status,reservation_date:reservationDate||row.reservation_date,reservation_time:reservationTime||row.reservation_time}});const template=rescheduled?"reservation_rescheduled":nextStatus&&nextStatus!==row.status?nextStatus==="confirmed"?"reservation_confirmed":nextStatus==="declined"?"reservation_declined":"":"";if(template)await sendTemplate({event:template,reservationId,customerName:row.customer_name,customerPhone:row.customer_phone,customerEmail:row.customer_email,reservationDate:reservationDate||row.reservation_date,reservationTime:reservationTime||row.reservation_time,guestCount:String(row.guest_count)});
  return json(200,{reservationId,status:nextStatus||row.status});
 }catch(error){console.error("Reservation update failed",error instanceof Error?error.message:"unknown");return json(400,{error:"Reservation could not be updated"})}
});
