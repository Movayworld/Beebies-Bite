(() => {
  const config=window.BEEBIES_SUPABASE_CONFIG||{};
  if(!config.url||!config.anonKey||!window.supabase?.createClient)return;
  const client=window.supabase.createClient(config.url,config.anonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const mapProduct=row=>({...row,id:row.id,name:row.name,desc:row.description,price:Number(row.price_pesewas||0)/100,category:row.menu_categories?.slug==="combos"?"Special Combos":row.menu_categories?.name||"Main Dishes",available:row.status==="available",photo_url:row.image_url||row.media_assets?.public_url||"",image_url:row.image_url||row.media_assets?.public_url||"",from:row.slug==="plain-rice-palava-stew"});
  window.BBStorefront={client,loadMenu:async()=>{
    const {data,error}=await client.from("products").select("*,menu_categories(name,slug),media_assets!products_primary_asset_id_fkey(public_url)").eq("is_published",true).eq("status","available").is("deleted_at",null).order("display_order");
    if(error)throw error;const products=(data||[]).map(mapProduct);
    const comboIds=products.filter(product=>product.category==="Special Combos").map(product=>product.id);
    if(comboIds.length){
      const {data:components,error:comboError}=await client.from("combo_items").select("combo_id,quantity,display_order,product:products!combo_items_product_id_fkey(slug,name)").in("combo_id",comboIds).order("display_order");
      if(comboError)console.warn("Combo contents could not be loaded; apply the public combo contents migration.",comboError.message);
      else{
        const menuContents={"plain-rice-only":"Plain Rice","grilled-chicken-only":"Grilled Chicken","fried-chicken-only":"Fried Chicken","beef-sauce-only":"Beef Sauce","fried-plantain-kelewele":"Fried Plantain (Kelewele)","boiled-yam-palava-stew":"Boiled Yam and Palava Sauce","plain-rice-palava-stew":"Plain Rice and Vegetable Stew","banku-fried-fish":"Banku with Fried Fish","potato-chips-gizzards":"Potato Chips with Peppered Gizzards"};
        const byCombo=new Map();
        (components||[]).forEach(component=>{if(!component.product)return;const slug=component.product.slug;let label=menuContents[slug]||component.product.name.replace(/ Only$/i,"");const comboSlug=products.find(product=>product.id===component.combo_id)?.slug;if(slug==="potato-chips-gizzards"&&["power-lunch-one","early-bird-two"].includes(comboSlug))label="Potato Chips with Peppered Gizzard";if(slug==="chicken-light-soup"&&comboSlug==="golden-hour-one")label="Chicken Soup";if(component.quantity>1)label=slug==="fried-chicken-only"?component.quantity+" Pieces of Fried Chicken":component.quantity+" × "+label;const rows=byCombo.get(component.combo_id)||[];rows.push(label);byCombo.set(component.combo_id,rows)});
        products.forEach(product=>{if(byCombo.has(product.id))product.contents=byCombo.get(product.id)});
      }
    }
    return products;
  },loadProductAddons:async(productId)=>{
    const {data,error}=await client.from("product_addons").select("id,name,price_pesewas,is_required,max_quantity,display_order").eq("product_id",productId).eq("is_active",true).order("display_order");
    if(error)throw error;return (data||[]).map(addon=>({...addon,price:Number(addon.price_pesewas||0)/100}));
  },loadContentSections:async()=>{
    const {data,error}=await client.from("content_sections").select("section_key,content").eq("status","published").eq("is_visible",true);
    if(error)throw error;return Object.fromEntries((data||[]).map(row=>[row.section_key,row.content||{}]));
  },applyContentSections:async()=>{
    const sections=await window.BBStorefront.loadContentSections();
    document.querySelectorAll("[data-cms-section][data-cms-field]").forEach(node=>{const value=sections[node.dataset.cmsSection]?.[node.dataset.cmsField];if(typeof value!=="string")return;if(node.dataset.cmsAttr==="src"||node.dataset.cmsAttr==="alt")node.setAttribute(node.dataset.cmsAttr,value);else node.textContent=value});
    return sections;
  },loadMenuCategories:async()=>{
    const {data,error}=await client.from("menu_categories").select("id,name,slug,cover:media_assets!menu_categories_cover_asset_fk(public_url,alt_text)").eq("is_published",true).eq("is_visible",true).is("deleted_at",null).order("display_order");
    if(error)throw error;return data||[];
  },loadDeliveryAreas:async()=>{
    const {data,error}=await client.from("delivery_areas").select("id,name,fee_pesewas,estimated_minutes").eq("is_enabled",true).order("display_order");
    if(error)throw error;return data||[];
  },loadPublicSettings:async()=>{
    const {data,error}=await client.from("site_settings").select("key,value").in("key",["delivery","geoapify"]);
    if(error)throw error;const values=Object.fromEntries((data||[]).map(row=>[row.key,row.value||{}]));if(!values.geoapify?.public_key&&config.geoapifyKey)values.geoapify={...(values.geoapify||{}),enabled:true,public_key:config.geoapifyKey};return values;
  }};
})();
