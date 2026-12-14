(()=>{
 const cfg=window.BEEBIES_SUPABASE_CONFIG||{},$=s=>document.querySelector(s),root=$("#deliveryList");
 if(!cfg.url||!cfg.anonKey||!window.supabase){$("#loginMessage").textContent="Supabase is not configured on this website.";return}
 const client=supabase.createClient(cfg.url,cfg.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
 const esc=s=>String(s??"").replace(/[&<>\"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
 async function load(){
  const {data:{user}}=await client.auth.getUser();if(!user)return;
  const {data:profile,error:pe}=await client.from("profiles").select("role,is_active,display_name").eq("id",user.id).maybeSingle();
  if(pe||profile?.role!=="courier"||!profile.is_active){await client.auth.signOut();$("#loginMessage").textContent="This login is not an active courier account.";return}
  $("#loginBox").hidden=true;$("#welcome").textContent="Hello, "+(profile.display_name||"Courier");
  const {data:courier,error:ce}=await client.from("couriers").select("id").eq("profile_id",user.id).eq("is_active",true).maybeSingle();
  if(ce||!courier){root.innerHTML="<p class='courier-error'>Your courier profile is inactive or not yet linked. Contact the restaurant.</p>";root.hidden=false;return}
  const {data:rows,error}=await client.from("delivery_assignments").select("id,status,tracking_note,orders(id,reference,status,customer_name,customer_phone,customer_email,delivery_formatted_address,delivery_latitude,delivery_longitude,notes,order_items(product_name,quantity))").eq("courier_id",courier.id).order("assigned_at",{ascending:false});
  if(error){root.innerHTML="<p class='courier-error'>Could not load your assigned deliveries: "+esc(error.message)+"</p>";root.hidden=false;return}
  root.hidden=false;
  const {data:publicSettings}=await client.from("site_settings").select("key,value").in("key",["geoapify"]);const geoKey=(publicSettings||[]).find(row=>row.key==="geoapify")?.value?.public_key;
  root.innerHTML=rows?.length?rows.map(row=>{
   const o=row.orders||{},coords=o.delivery_latitude!=null&&o.delivery_longitude!=null;
   const items=(o.order_items||[]).map(i=>esc(i.quantity)+" × "+esc(i.product_name)).join(" · ");
   const url=coords?"https://www.google.com/maps/dir/?api=1&destination="+o.delivery_latitude+","+o.delivery_longitude:"";
   const phone=esc(o.customer_phone);
   return "<article class='courier-card'><h2>Order #"+esc(o.reference)+"</h2><p class='courier-muted'>"+esc(row.status||o.status)+" · "+items+"</p><p><strong>"+esc(o.customer_name)+"</strong><br><a href='tel:"+phone+"'>Call "+phone+"</a></p><p>"+esc(o.delivery_formatted_address||"Saved map location")+"</p>"+(coords?"<div class='courier-map' id='courier-map-"+esc(row.id)+"'></div><a target='_blank' rel='noopener' href='"+esc(url)+"'>Open directions</a>":"<p class='courier-error'>This delivery has no saved coordinates.</p>")+"<p>"+esc(o.notes||"")+"</p>"+(row.status!=="delivered"?"<button class='done' data-update='"+esc(row.id)+"' data-status='"+(row.status==="picked_up"?"delivered":"picked_up")+"'>"+(row.status==="picked_up"?"Mark delivered":"Mark picked up")+"</button>":"<strong>Delivered</strong>")+"</article>";
  }).join(""):"<article class='courier-card'><h2>No assigned deliveries</h2><p>New delivery assignments will appear here.</p></article>";
  if(geoKey&&window.maplibregl)(rows||[]).forEach(row=>{const o=row.orders||{},host=document.getElementById("courier-map-"+row.id);if(!host||o.delivery_latitude==null||o.delivery_longitude==null)return;const center=[Number(o.delivery_longitude),Number(o.delivery_latitude)],map=new maplibregl.Map({container:host,style:"https://maps.geoapify.com/v1/styles/osm-carto/style.json?apiKey="+encodeURIComponent(geoKey),center,zoom:15});new maplibregl.Marker({color:"#850b1b"}).setLngLat(center).addTo(map);map.addControl(new maplibregl.NavigationControl({showCompass:false}),"top-right")});
 }
 $("#loginForm").addEventListener("submit",async e=>{e.preventDefault();const data=new FormData(e.currentTarget),{error}=await client.auth.signInWithPassword({email:data.get("email"),password:data.get("password")});if(error){$("#loginMessage").textContent=error.message;return}await load()});
 root.addEventListener("click",async e=>{const button=e.target.closest("[data-update]");if(!button)return;button.disabled=true;const {data,error}=await client.functions.invoke("courier-update-delivery",{body:{assignmentId:button.dataset.update,status:button.dataset.status}});if(error){button.disabled=false;alert(data?.error||error.message);return}await load()});
 load();
})();
