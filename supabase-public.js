(() => {
  const config=window.BEEBIES_SUPABASE_CONFIG||{};
  if(!config.url||!config.anonKey||!window.supabase?.createClient)return;
  const client=window.supabase.createClient(config.url,config.anonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const mapProduct=row=>({...row,id:row.id,name:row.name,desc:row.description,price:Number(row.price_pesewas||0)/100,category:row.menu_categories?.slug==="combos"?"Special Combos":row.menu_categories?.name||"Main Dishes",available:row.status==="available",photo_url:row.media_assets?.public_url||"",image_url:row.media_assets?.public_url||"",from:false});
  window.BBStorefront={client,loadMenu:async()=>{
    const {data,error}=await client.from("products").select("*,menu_categories(name,slug),media_assets(public_url)").eq("is_published",true).eq("status","available").is("deleted_at",null).order("display_order");
    if(error)throw error;return (data||[]).map(mapProduct);
  },loadDeliveryAreas:async()=>{
    const {data,error}=await client.from("delivery_areas").select("id,name,fee_pesewas,estimated_minutes").eq("is_enabled",true).order("display_order");
    if(error)throw error;return data||[];
  }};
})();
