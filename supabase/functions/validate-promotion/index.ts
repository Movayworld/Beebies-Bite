import { createClient } from "npm:@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async request=>{
  if(request.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(request.method!=="POST")return json(405,{error:"Method not allowed."});
  try{
    const {code,subtotalPesewas,items}=await request.json();
    if(typeof code!=="string"||!code.trim()||!Array.isArray(items)||!items.length)return json(400,{error:"Enter an offer code and add food to your order."});
    const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)return json(503,{error:"Offer service is unavailable."});
    const db=createClient(url,key,{auth:{persistSession:false}}),now=new Date().toISOString();
    const {data:promo,error}=await db.from("promotions").select("id,code,discount_type,discount_value,minimum_order_pesewas,usage_limit,usage_count,starts_at,expires_at,product_ids,category_ids").ilike("code",code.trim()).eq("is_enabled",true).maybeSingle();
    if(error)throw error;if(!promo)return json(404,{error:"That offer code is not available."});
    if(promo.starts_at&&promo.starts_at>now)return json(422,{error:"That offer has not started yet."});
    if(promo.expires_at&&promo.expires_at<=now)return json(422,{error:"That offer has expired."});
    if(promo.usage_limit!==null){const {count,error:reservationError}=await db.from("coupon_redemptions").select("id",{count:"exact",head:true}).eq("promotion_id",promo.id).eq("status","reserved").gt("reserved_until",now);if(reservationError)throw reservationError;if(promo.usage_count+(count||0)>=promo.usage_limit)return json(422,{error:"That offer has reached its redemption limit."});}
    const subtotal=Math.max(0,Math.floor(Number(subtotalPesewas)||0));if(subtotal<promo.minimum_order_pesewas)return json(422,{error:`This offer needs a minimum order of GH₵${(promo.minimum_order_pesewas/100).toFixed(2)}.`});
    let eligible=subtotal;const products=promo.product_ids||[],categories=promo.category_ids||[];
    if(products.length||categories.length){const ids=items.map((item:Record<string,unknown>)=>String(item.product_id||""));const {data:rows,error:productError}=await db.from("products").select("id,category_id,price_pesewas").in("id",ids);if(productError)throw productError;eligible=(rows||[]).filter(row=>products.includes(row.id)||categories.includes(row.category_id)).reduce((sum,row)=>{const line=items.find((item:Record<string,unknown>)=>item.product_id===row.id);return sum+Number(row.price_pesewas||0)*Math.max(1,Number(line?.quantity)||1)},0);}
    if(!eligible)return json(422,{error:"That offer does not apply to the items in your order."});
    const discount=Math.min(eligible,promo.discount_type==="percentage"?Math.floor(eligible*Math.min(100,Number(promo.discount_value))/100):Number(promo.discount_value));
    return json(200,{code:promo.code,discountPesewas:discount});
  }catch(error){console.error("Offer validation failed",error instanceof Error?error.message:"unknown");return json(500,{error:"We could not check that offer right now."});}
});
