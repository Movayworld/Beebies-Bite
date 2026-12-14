import { createClient } from "npm:@supabase/supabase-js@2";
import { sendTemplate } from "../_shared/notifications.ts";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});

Deno.serve(async request=>{
  if(request.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(request.method!=="POST")return json(405,{error:"Method not allowed."});
  try{
    const payload=await request.json();
    if(!payload?.customer||!Array.isArray(payload.items))return json(400,{error:"Customer details and order items are required."});
    const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if(!url||!key)return json(503,{error:"Order service is not configured."});
    const admin=createClient(url,key,{auth:{persistSession:false}});
    const {data,error}=await admin.rpc("create_order_secure",{p_order:payload});
    if(error){console.error("Secure order creation rejected",error.message);return json(422,{error:error.message});}
    try{const {data:order}=await admin.from("orders").select("customer_name,customer_phone,customer_email,total_pesewas").eq("id",data.order_id).single();if(order){const payload={orderId:data.order_id,customerName:order.customer_name,customerPhone:order.customer_phone,customerEmail:order.customer_email,orderNumber:data.reference,orderTotal:"GH₵"+(Number(order.total_pesewas)/100).toFixed(2)};await Promise.allSettled([sendTemplate({event:"order_received",...payload}),sendTemplate({event:"order_received_admin",...payload})])}}catch(notificationError){console.error("Order notification could not be delivered",notificationError instanceof Error?notificationError.message:"unknown")}
    return json(201,{orderId:data.order_id,reference:data.reference,amountPesewas:data.amount_pesewas,currency:data.currency,paymentStatus:"pending"});
  }catch(error){console.error("Order creation failed",error instanceof Error?error.message:"unknown");return json(400,{error:"The order request could not be processed."});}
});
