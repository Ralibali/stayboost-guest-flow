const fs=require('node:fs');
const p="src/lib/supabase.ts";
const s=fs.readFileSync(p,'utf8');
if (!s.includes('? createClient(url!, anonKey!)'))throw Error("client fixture mismatch");
const fixture=`
const session={user:{id:"owner",email:"owner@example.invalid"}}
const property={id:"p",accommodation_vat_rate:12,booking_form:{},cancellation_policy:null,guest_info_translations:{},name:"Exempelgården",slug:"exempel",owner_id:"owner",booking_enabled:true,contact_email:"owner@example.invalid",contact_phone:"000",legal_address:"Testgatan 1",org_number:"559272-0220",vat_number:"SE559272022001",legal_name:"Test AB",checkin_time:"15:00",checkout_time:"11:00",sirvoy_webhook_token:"REDACT_ME_IN_THIS_VIEW",chat_color:"#aaaaaa",chat_position:"right",chat_title:"Test",chat_greeting:"Hej",chat_button_label:"Fråga",chat_enabled:false,guest_ai_enabled:false,chat_email:null,guest_ai_instructions:null,booking_terms_url:"https://example.com/terms",swish_number:null,wifi_name:null,wifi_password:null,house_rules:null,directions:null,review_url:null,max_stay:30,swish_hold_minutes:60};
const units=[{id:"u",property_id:"p",name:"Tältet",active:true,max_guests:3,price_per_night:1000,base_price:1000,amenities:[],gallery:[],description:null,image_url:null,bed_description:null,size_sqm:null,checkin_instructions:null,door_code:null,sort_order:0,ical_feed_token:"local-only",weekend_pct:0,min_stay:1,cleaning_fee:0,monthly_mult:Array(12).fill(1),external_ref:null,party_pricing_enabled:false,adult_prices:[1000,1000,1000],child_price_per_night:0,child_free_through_age:2,child_max_age:12}];
const bookings=[0,1,2].map(n=>({id:"stay-"+n,unit_id:"u",unit:units[0],property_id:"p",source:"ical",status:"confirmed",stay_status:"expected",payment_status:"none",guests:2,guest_name:"Testpost",checkin_date:n===2?"2027-06-17":"2027-06-10",checkout_date:n===2?"2027-06-19":"2027-06-13",ical_missing_since:n===1?"2026-11-25":null,ical_missing_count:n===1?10:0,created_at:"2026-11-01T10:00:00Z"}));
let marked=false;
const fake={
auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session.user}})},
functions:{invoke:async()=>({data:{emailConfigured:true,roomRefs:[],imports:[],rows:[],records:[],payments:[],archives:[],files:[],items:[],total:0,hasMore:false,bookingCount:0,sourceRows:0,paymentCount:0,paymentsNeedingReview:0,stripeConfigured:true,stripeWebhookConfigured:true,smsConfigured:false,enabledSmsTemplates:0,paymentCheck:{status:'waiting'}},error:null})},
rpc:async()=>({data:[],error:null}),
from(name){
let rows=({properties:[property],units,bookings:[],ical_duplicate_review:[{booking_id:"stay-1",marked}],ical_duplicate_marks:[{booking_id:"stay-1"}]})[name]||[];
let proxy;
proxy=new Proxy({},{get:(_,key)=>{
 if(key==="then"&&name==="units")return ok=>setTimeout(()=>ok({data:rows,error:null,count:rows.length}),1800);
 if(key==="then")return (ok)=>ok({data:rows,error:null,count:rows.length});
 if(key==="insert"&&name==="ical_duplicate_marks")return ()=>{marked=true;return proxy};
 if(key==="delete"&&name==="ical_duplicate_marks")return ()=>{marked=false;return proxy};
 if(key==="single"||key==="maybeSingle")return async()=>({data:rows[0]||null,error:null});
 return ()=>proxy;
}});
return proxy;
}};
`;
fs.writeFileSync(p,s.replace("export const supabase: SupabaseClient",fixture+"\nexport const supabase: SupabaseClient").replace("? createClient(url!, anonKey!)","? fake as unknown as SupabaseClient"));