import { createClient } from "npm:@supabase/supabase-js@2";

const html=(status:number,title:string,message:string)=>new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Beebies Bites</title><body style="margin:0;background:#fff3de;color:#650d18;font:16px/1.5 Arial,sans-serif"><main style="max-width:560px;margin:12vh auto;padding:36px;background:#fffaf0;border:1px solid #efd9b8;border-radius:24px;text-align:center"><h1 style="font-size:32px">${title}</h1><p>${message}</p><b>Beebies Bites · Good Food. Great Mood.</b></main></body></html>`,{status,headers:{"Content-Type":"text/html; charset=utf-8"}});
Deno.serve(async request=>{
  if(request.method!=="GET"&&request.method!=="POST")return html(405,"Not available","Use the unsubscribe link from your email.");
  try{
    const token=request.method==="GET"?new URL(request.url).searchParams.get("token"):String((await request.json()).token||"");
    if(!token)return html(400,"Link not valid","The unsubscribe link is missing its confirmation code.");
    const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)return html(503,"Please try again","We could not update your email preferences right now.");
    const db=createClient(url,key,{auth:{persistSession:false}}),{data,error}=await db.from("newsletter_subscribers").update({status:"unsubscribed"}).eq("unsubscribe_token",token).select("id").maybeSingle();
    if(error)throw error;if(!data)return html(404,"Link not valid","This unsubscribe link may already have been used.");
    return html(200,"You’re unsubscribed","You will no longer receive Beebies Bites newsletter emails. You can subscribe again from our website at any time.");
  }catch(error){console.error("Newsletter unsubscribe failed",error instanceof Error?error.message:"unknown");return html(500,"Please try again","We could not update your email preferences right now.");}
});
