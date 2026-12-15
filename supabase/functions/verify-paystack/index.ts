import { createClient } from "npm:@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});

Deno.serve(async request=>{
  if(request.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(request.method!=="POST")return json(405,{error:"Method not allowed."});
  const secret=Deno.env.get("PAYSTACK_SECRET_KEY"),url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!secret||!url||!service)return json(503,{error:"Payment verification is not configured."});
  try{
    const {reference}=await request.json();if(typeof reference!=="string"||reference.length>180)return json(400,{error:"A valid payment reference is required."});
    const admin=createClient(url,service,{auth:{persistSession:false}});
    const {data:payment,error}=await admin.from("payments").select("id,order_id,amount_pesewas,currency,status").eq("reference",reference).maybeSingle();
    if(error||!payment)return json(404,{error:"Payment record not found."});
    const response=await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,{headers:{Authorization:`Bearer ${secret}`}});
    const result=await response.json();
    const verified=response.ok&&result.status&&result.data?.status==="success"&&Number(result.data.amount)===payment.amount_pesewas&&result.data.currency===payment.currency;
    if(!verified){if(result.data?.status==="failed"||result.data?.status==="abandoned"){await admin.from("payments").update({status:result.data.status,raw_response:{status:result.data.status}}).eq("id",payment.id);await admin.from("coupon_redemptions").update({status:"released",reserved_until:null}).eq("order_id",payment.order_id).eq("status","reserved")}return json(402,{error:"The payment has not been verified as successful."});}
    const {error:settlementError}=await admin.rpc("settle_paystack_payment",{p_reference:reference,p_transaction_id:String(result.data.id),p_channel:String(result.data.channel||"")});
    if(settlementError){console.error("Payment settlement failed",settlementError.message);return json(500,{error:"Verified payment could not be recorded. Please contact the restaurant with your payment reference."});}
    const {data:order}=await admin.from("orders").select("reference").eq("id",payment.order_id).maybeSingle();
    return json(200,{verified:true,orderId:payment.order_id,orderReference:order?.reference||null,amountPesewas:payment.amount_pesewas,currency:payment.currency});
  }catch(error){console.error("Payment verification failed",error instanceof Error?error.message:"unknown");return json(400,{error:"Payment verification could not be completed."});}
});
