# escolhe os lugares que interessam a quem carrega e descarrega
import duckdb,time
c=duckdb.connect()
TUDO="""manufacturer supplier_or_distributor storage_facility b2b_transportation_and_storage_service wholesaler b2b_service b2b_industrial_and_machine_service b2b_energy_and_utility_service
warehouse_club_store agricultural_service winery brewery distillery industrial_facility_or_service travel_and_transportation superstore farmers_market market food_service services_and_business
rail_facility_or_service air_transport_facility_or_service airport""".split()
SEMBQ="automotive_service corporate_or_business_office farm vehicle_parts_store building_or_construction_service vehicle_service vehicle_dealer".split()
MARCA="food_and_beverage_store hardware_home_and_garden_store department_store discount_store shopping electronics_store auto_dealer convenience_store fashion_and_apparel_store shopping_mall".split()
PAD=r"(^|[^\pL])(s\.?a\.?|s\.?l\.?(u\.?)?|s\.?a\.?u\.?|s\.?a\.?s\.?|sarl|s\.?r\.?l\.?s?|s\.?p\.?a\.?|gmbh|a\.?g\.?|kg|b\.?v\.?|n\.?v\.?|bvba|ltd|limited|plc|lda|a/s|aps|ab|oy|sp\.? ?z ?o\.?o\.?|s\.?r\.?o\.?|kft|d\.?o\.?o\.?|coop\pL*|sca|grup+[oe]?|group)([^\pL]|$)"
LOG=r"logist|logíst|transp|spedi|cargo|freight|fracht|haulage|trucking|truck|lager|almac[eé]n|armaz|entrep[oô]t|warehouse|depot|dep[oó]sito|magazz|magazyn|distrib|plataforma|platform|fulfil|supply|frigo|frío|frio|cold|k[uü]hl|kühl|surgel|congel|terminal|factory|f[aá]bri|fabbri|usine|werk|industri|planta|zakład|hub|centro log|expedi|cross.?dock|mercado abast|merca"
sel=f"""select n,st,l,p,cc,b,c,k,src,x,y from 'eu.parquet' where n is not null and length(n) between 2 and 90 and coalesce(s,'') not in ('permanently_closed') and c>=0.3 and coalesce(cc,'')<>'TR'
 and not regexp_matches(lower(n),'packstation|locker|paketbox|parcel ?shop|paketshop|inpost|punto pack|pickup point|abholstation')
 and (k in ({','.join(repr(x) for x in TUDO)}) or (src<>'BrightQuery' and k in ({','.join(repr(x) for x in SEMBQ)}))
  or (b is not null and k in ({','.join(repr(x) for x in MARCA)}))
  or (src<>'BrightQuery' and regexp_matches(lower(n),'{PAD}') and k not in ('real_estate_service','financial_service','attorney_or_law_firm','legal_service','dental_clinic','personal_or_beauty_service','bank_or_credit_union','atm'))
  or (regexp_matches(lower(n),'{LOG}') and k not in ('restaurant','bar','cafe','personal_or_beauty_service','historic_site','museum','christian_place_of_worship','ev_charging_station','river','lake','hotel','casual_eatery','art_gallery')))"""
if __name__=='__main__':
  t=time.time();c.execute(f"copy ({sel}) to 'sel.parquet' (format parquet)")
  print(time.time()-t,c.sql("select count(*),count(distinct lower(n)),sum((l is null)::int),sum((st is null)::int) from 'sel.parquet'").fetchall())
  print(c.sql("select src,count(*) from 'sel.parquet' group by 1 order by 2 desc").fetchall())
  print(c.sql("select k,count(*) n from 'sel.parquet' group by 1 order by 2 desc limit 25").fetchall())
  print(c.sql("select n,l,k from 'sel.parquet' using sample 40").fetchall())
