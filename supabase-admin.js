(() => {
  const config = window.BEEBIES_SUPABASE_CONFIG || {};
  let client = null;
  let ready = false;
  let liveChannel = null;
  const host = () => document.querySelector("#adminContent");
  const esc = value => String(value ?? "").replace(/[&<>\"]/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'\"':"&quot;"}[char]));
  const setupView = () => {
    const root = host(); if (!root) return;
    const sdkMissing=!window.supabase?.createClient;
    root.innerHTML = '<section class="admin-auth-card"><span class="admin-auth-mark">BB</span><p class="eyebrow">Secure restaurant workspace</p><h1>Connect the Beebies Bites admin</h1><p>The admin panel requires Supabase sign-in and a database-backed owner or admin role. Add the public anon/publishable key in <code>supabase-config.js</code>.</p><div class="admin-auth-alert"><strong>'+(sdkMissing?'Supabase client could not load':'Browser key is missing')+'</strong><span>'+(sdkMissing?'The Supabase browser library did not load. Check the network connection and refresh.':'The database has been migrated, but this browser has no public project key yet. The admin will not show sample figures as live data.')+'</span></div><a href="supabase/DEPLOY.md" target="_blank" rel="noopener">Open Supabase migration and function instructions</a></section>';
  };
  const loginView = (message = "") => {
    const root=host(); if(!root)return;
    root.innerHTML='<form class="admin-auth-card admin-login-card" id="adminLoginForm"><span class="admin-auth-mark">BB</span><p class="eyebrow">Beebies Bites · Management</p><h1>Admin sign in</h1><p>Enter your Beebies Bites administrator credentials to continue.</p><label>Email<input name="email" type="email" autocomplete="username" value="giddelotabil30@gmail.com" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button type="submit">Sign in securely</button><p class="admin-auth-message" role="status">'+esc(message)+'</p></form>';
    root.querySelector("#adminLoginForm").addEventListener("submit",async event=>{
      event.preventDefault(); const button=event.currentTarget.querySelector("button"); button.disabled=true; button.textContent="Signing in…";
      const data=new FormData(event.currentTarget); const {error}=await client.auth.signInWithPassword({email:data.get("email"),password:data.get("password")});
      if(error){loginView(error.message);return} await open();
    });
  };
  const deniedView = async () => {await client.auth.signOut();loginView("This account is not yet enabled for Beebies Bites administration.")};
  async function open(){
    ready=false;
    if(!config.url||!config.anonKey||!window.supabase?.createClient){setupView();return false}
    if(!client)client=window.supabase.createClient(config.url,config.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    const {data:{session},error}=await client.auth.getSession();
    if(error){loginView("Could not check the current session. Please retry.");return false}
    if(!session){loginView();return false}
    const {data:profile,error:profileError}=await client.from("profiles").select("role,is_active,display_name").eq("id",session.user.id).maybeSingle();
    if(profileError){loginView("Could not verify your admin role. Check that the migration has been applied.");return false}
    if(!profile?.is_active||!['owner','admin'].includes(profile.role)){await deniedView();return false}
    const profileButton=document.querySelector("[data-admin-profile]"),profileName=profileButton?.querySelector("span:nth-child(2)"),avatar=profileButton?.querySelector(".admin-avatar");
    if(profileName){profileName.childNodes[0].textContent="Hello, "+(profile.display_name||session.user.email?.split("@")[0]||"Admin");const roleLabel=profileName.querySelector("small");if(roleLabel)roleLabel.textContent=profile.role==="owner"?"Restaurant Owner":"Administrator"}
    if(avatar)avatar.textContent=(profile.display_name||session.user.email||"A").trim().charAt(0).toUpperCase();
    ready=true;
    if(typeof window.renderAdmin === "function")window.renderAdmin();
    return true;
  }
  const mapProduct = row => ({...row,id:row.id,name:row.name,desc:row.description,price:Number(row.price_pesewas||0)/100,category:row.menu_categories?.slug==="combos"?"Special Combos":row.menu_categories?.name||"Main Dishes",available:row.status==="available",photo_url:row.image_url||row.media_assets?.public_url||"",image_url:row.image_url||row.media_assets?.public_url||"",from:false});
  const mapOrder = row => {
    const statusNames={pending_payment:"Pending Payment",paid:"Paid",new:"New Order",confirmed:"Confirmed",received:"Order Received",preparing:"Preparing",ready:"Ready for Delivery",ready_for_collection:"Ready for Collection",out_for_delivery:"Out for Delivery",delivered:"Delivered",cancelled:"Cancelled",refunded:"Refunded"};
    const payment=row.payments?.slice().sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))[0];
    return {...row,id:row.id,ref:row.reference,status:statusNames[row.status]||row.status,paymentStatus:payment?.status==="success"?"Paid":payment?.status||"Pending Payment",paymentMethod:payment?.provider||"—",total:Number(row.total_pesewas||0)/100,subtotal:Number(row.subtotal_pesewas||0)/100,deliveryFee:Number(row.delivery_fee_pesewas||0)/100,createdAt:row.created_at,customer:{name:row.customer_name,phone:row.customer_phone,email:row.customer_email,area:row.delivery_area_id||"",address:row.delivery_formatted_address||row.delivery_address||"",latitude:row.delivery_latitude,longitude:row.delivery_longitude},items:(row.order_items||[]).map(item=>({id:item.product_id,name:item.product_name,price:Number(item.unit_price_pesewas||0)/100,quantity:item.quantity,total:Number(item.line_total_pesewas||0)/100}))};
  };
  async function loadSnapshot(){
    if(!ready||!client)throw new Error("Admin access is not authenticated.");
    const [ordersResult,productsResult,customersResult,paymentsResult,settingsResult,reviewsResult,couriersResult,assignmentsResult]=await Promise.all([
      client.from("orders").select("*,order_items(*),payments(*)").is("deleted_at",null).order("created_at",{ascending:false}).limit(500),
      client.from("products").select("*,menu_categories(name,slug),media_assets!products_primary_asset_id_fkey(public_url)").is("deleted_at",null).order("display_order"),
      client.from("customers").select("id,name,email,phone,created_at").order("created_at",{ascending:false}).limit(1000),
      client.from("payments").select("id,order_id,provider,reference,amount_pesewas,currency,status,channel,created_at,verified_at").order("created_at",{ascending:false}).limit(1000),
      client.from("site_settings").select("key,value"),
      client.from("reviews").select("rating").eq("status","published"),
      client.from("couriers").select("id,full_name,phone,email,is_active").eq("is_active",true).order("full_name"),
      client.from("delivery_assignments").select("order_id,courier_id")
    ]);
    for(const result of [ordersResult,productsResult,customersResult,paymentsResult,settingsResult,reviewsResult])if(result.error)throw result.error;
    for(const result of [couriersResult,assignmentsResult])if(result.error&&!['42P01','PGRST205'].includes(result.error.code))throw result.error;
    const remoteOrders=ordersResult.data.map(mapOrder);
    const remoteCustomers=customersResult.data.map(customer=>{const related=remoteOrders.filter(order=>order.customer_id===customer.id);return {...customer,orders:related.length,paid:related.filter(order=>order.paymentStatus==="Paid").reduce((sum,order)=>sum+order.total,0)}});
    const settings={};for(const row of settingsResult.data){if(row.key==="delivery")settings.deliveryFee=row.value?.default_fee_pesewas==null?"":Number(row.value.default_fee_pesewas)/100;else settings[row.key]=row.value}
    if(!liveChannel){liveChannel=client.channel("beebies-admin-live").on("postgres_changes",{event:"*",schema:"public",table:"orders"},()=>refresh()).on("postgres_changes",{event:"*",schema:"public",table:"payments"},()=>refresh()).on("postgres_changes",{event:"*",schema:"public",table:"reviews"},()=>refresh()).subscribe()}
    const ratings=reviewsResult.data.map(review=>Number(review.rating)).filter(rating=>rating>=1&&rating<=5);
    const averageRating=ratings.length?ratings.reduce((sum,rating)=>sum+rating,0)/ratings.length:null;
    return {orders:remoteOrders,menu:productsResult.data.map(mapProduct),customers:remoteCustomers,payments:paymentsResult.data,settings,averageRating,couriers:couriersResult.data||[],assignments:assignmentsResult.data||[]};
  }
  async function refresh(){try{if(!ready)return;const snapshot=await loadSnapshot();if(typeof window.applyRemoteAdminSnapshot==="function")window.applyRemoteAdminSnapshot(snapshot)}catch(error){console.error("Admin refresh failed",error)}}
  window.BBAdminAccess={open,isReady:()=>ready,requiresAuth:()=>Boolean(config.url&&config.anonKey),client:()=>client,loadSnapshot,retry:async()=>{window.__adminRemoteLoaded=false;await open()},refresh,signOut:async()=>{ready=false;window.__adminRemoteLoaded=false;if(liveChannel){await client.removeChannel(liveChannel);liveChannel=null}if(client)await client.auth.signOut()}};
  window.addEventListener("bb-admin-signout",()=>window.BBAdminAccess.signOut());
  window.addEventListener("bb-admin-session-change",()=>{if(location.hash==="#admin")open()});
})();
