import { createClient } from "npm:@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});

Deno.serve(async request=>{
  if(request.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(request.method!=="POST")return json(405,{error:"Method not allowed."});
  const secret=Deno.env.get("PAYSTACK_SECRET_KEY"),url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),siteUrl=Deno.env.get("APP_SITE_URL");
  if(!secret||!url||!service||!siteUrl)return json(503,{error:"Paystack or the website callback URL is not configured on the server."});
  try{
    const {orderId}=await request.json();if(typeof orderId!=="string")return json(400,{error:"Order reference is required."});
    const admin=createClient(url,service,{auth:{persistSession:false}});
    const {data:order,error}=await admin.from("orders").select("id,reference,customer_email,status,total_pesewas,currency").eq("id",orderId).maybeSingle();
    if(error||!order)return json(404,{error:"Order not found."});
    if(order.status!=="pending_payment")return json(409,{error:"This order is no longer awaiting payment."});
    if(!order.customer_email)return json(422,{error:"Add an email address to receive the secure payment receipt."});
    const reference=`${order.reference}-${crypto.randomUUID()}`;
    const response=await fetch("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{Authorization:`Bearer ${secret}`,"Content-Type":"application/json"},body:JSON.stringify({email:order.customer_email,amount:order.total_pesewas,currency:"GHS",reference,callback_url:`${siteUrl.replace(/\/$/,"")}/?payment_return=1`,channels:["mobile_money","card"],metadata:{order_id:order.id,order_reference:order.reference}})});
    const result=await response.json();
    if(!response.ok||!result.status){console.error("Paystack initialization rejected",result.message||response.status);return json(502,{error:"Paystack could not initialize this payment."});}
    const {error:insertError}=await admin.from("payments").insert({order_id:order.id,provider:"paystack",reference,amount_pesewas:order.total_pesewas,currency:"GHS",status:"pending",channel:"checkout"});
    if(insertError){console.error("Payment record insert failed",insertError.message);return json(500,{error:"Payment record could not be saved."});}
    return json(200,{authorizationUrl:result.data.authorization_url,reference});
  }catch(error){console.error("Paystack initialization failed",error instanceof Error?error.message:"unknown");return json(400,{error:"Payment could not be initialized."});}
});
