import { createClient } from "npm:@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async request=>{
  if(request.method==="OPTIONS")return new Response("ok",{headers:cors});if(request.method!=="POST")return json(405,{error:"Method not allowed."});
  const uploaded:string[]=[];
  try{
    const body=await request.json(),reference=String(body.reference||"").trim().toUpperCase(),phone=String(body.phone||"").replace(/\D/g,""),rating=Number(body.rating),text=String(body.body||"").trim(),files=Array.isArray(body.images)?body.images:[];
    if(!reference||phone.length<8||!Number.isInteger(rating)||rating<1||rating>5||text.length>2000||files.length>3)return json(400,{error:"Enter your order reference, phone, rating, and a short review. Add up to three photos."});
    const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)return json(503,{error:"Reviews are not available right now."});
    const db=createClient(url,key,{auth:{persistSession:false}}),{data:order,error}=await db.from("orders").select("id,status,customer_phone,customer_name,customer_id").eq("reference",reference).maybeSingle();
    if(error)throw error;if(!order||order.status!=="delivered"||String(order.customer_phone||"").replace(/\D/g,"")!==phone)return json(403,{error:"A delivered order with those details could not be verified."});
    const imageUrls:string[]=[];
    for(let i=0;i<files.length;i++){
      const file=files[i],type=String(file?.type||""),allowed=["image/jpeg","image/png","image/webp"];
      if(!allowed.includes(type)||typeof file.data!=="string")return json(400,{error:"Review photos must be JPG, PNG, or WebP images."});
      const bytes=Uint8Array.from(atob(file.data.split(",").pop()||""),c=>c.charCodeAt(0));if(bytes.length>3*1024*1024)return json(413,{error:"Each review photo must be 3 MB or smaller."});
      const ext=type.split("/")[1].replace("jpeg","jpg"),path=`${order.id}/${crypto.randomUUID()}.${ext}`,saved=await db.storage.from("review-images").upload(path,bytes,{contentType:type,upsert:false});if(saved.error)throw saved.error;
      uploaded.push(path);imageUrls.push(db.storage.from("review-images").getPublicUrl(path).data.publicUrl);
    }
    const inserted=await db.from("reviews").insert({order_id:order.id,customer_id:order.customer_id,customer_name:order.customer_name,rating,body:text,image_urls:imageUrls,status:"pending"}).select("id").single();
    if(inserted.error){if(inserted.error.code==="23505")return json(409,{error:"A review has already been submitted for this order."});throw inserted.error;}
    return json(201,{message:"Thanks for sharing your Beebies Bites experience. Your review is awaiting approval."});
  }catch(error){console.error("Review submission failed",error instanceof Error?error.message:"unknown");return json(500,{error:"We could not save your review. Please try again."});}
});
