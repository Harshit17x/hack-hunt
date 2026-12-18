// Map only a stated venue to a region. Remote host names and eligibility are separate.
const places={
  Gujarat:'ahmedabad|surat|vadodara|baroda|gandhinagar|rajkot|anand|bhavnagar|jamnagar|nadiad|kutch|mehsana',
  Maharashtra:'mumbai|nagpur|pune|thane|amravati|karjat|sangli|kharghar|vashi|wardha|nashik',
  'Madhya Pradesh':'indore|bhopal|ujjain|gwalior|vidisha',
  'Tamil Nadu':'chennai|coimbatore|madurai|thiruvallur|vellore|tiruchirappalli|erode',
  'Uttar Pradesh':'lucknow|noida|kanpur|gorakhpur|varanasi|mathura|prayagraj|meerut|ghaziabad',
  'Andhra Pradesh':'bhimavaram|vijayawada|tirupati|visakhapatnam|guntur',
  'West Bengal':'kolkata|kalyani|kharagpur|bidhannagar|durgapur|siliguri',
  Karnataka:'bengaluru|bangalore|mysore|mysuru|mangaluru|hubli',
  Kerala:'thrissur|kochi|kozhikode|thiruvananthapuram|calicut',
  Delhi:'new delhi|pitampura',Punjab:'rajpura|patiala|mohali',Haryana:'gurgaon|gurugram|faridabad',
  Telangana:'hyderabad|sangareddi|sangareddy|warangal',Rajasthan:'jaipur|jodhpur|udaipur',
  Odisha:'raurkela|rourkela|bhubaneswar',Goa:'sanquelim|panaji',Bihar:'patna',Chhattisgarh:'raipur|bhilai',
  Assam:'guwahati',Uttarakhand:'dehradun|roorkee',Jharkhand:'ranchi',Chandigarh:'chandigarh'
}
const venues=Object.entries(places).map(([name,cities])=>[name,new RegExp('\\b('+name+'|'+cities+')\\b','i')])

// Edition-specific details from the linked public calls, reviewed 18 Dec 2026.
// They enrich a matching listing, never create a new application.
const programmes={
  'bhashini-senior-citizen-digital-innovation-challenge':{
    agency:'Government of Goa · Digital India BHASHINI',region:'Goa',prize:'₹50 lakh pool',
    brief:'Build Sangath, a multilingual voice assistant that helps older adults reach government services, ask for help and stay connected.',
    steps:'Register and submit a proposal together. Shortlisted teams develop a prototype from 28 December to 22 January.'
  },
  'bhashini-safety-innovation-challenge':{
    agency:'South Coast Railway · Digital India BHASHINI',
    brief:'Help railway safety teams check whether staff followed the required communication protocol at level crossings.',
    eligibility:'The call invites startups, technology developers and research institutions.',
    steps:'Submit a proposal with registration. Prototype evaluation follows screening, with final evaluation in February 2027.'
  },
  'bhashini-build-for-lepcha-and-bhutia-hackathon':{
    agency:'Government of Sikkim · Digital India BHASHINI',region:'Sikkim',prize:'₹1 crore pool',
    brief:'Assess and improve language AI for Lepcha and Bhutia with support from linguists and local communities.',
    steps:'Submit your proposal and prepare a pitch. The next rounds cover benchmarking, collecting data and validating the models.'
  },
  nirman:{
    agency:'UPDESCO · Government of Uttar Pradesh',region:'Uttar Pradesh',prize:'₹1 crore pool',
    brief:'Develop language technology for Bhojpuri, Braj, Bundelkhandi or Awadhi.',
    steps:'Register with a proposal. Shortlisted teams benchmark existing models and prepare language data for validation.'
  },
  mp:{agency:'Government of Madhya Pradesh',region:'Madhya Pradesh',brief:'Propose a solution for mobility, safety, sanitation or logistics at Simhasth 2028 in Ujjain.'},
  'nsm-science-2027':{agency:'National Supercomputing Mission',brief:'Apply machine learning to a scientific or engineering problem. Shortlisted teams present their work at C-DAC in Pune.'},
  'unstop-1843198':{official:'https://www.scetathon.com/',eventDates:'29–30 January 2027',
    venue:'SCET campus, Dr. R. K. Desai Marg, Athwalines, Surat, Gujarat',
    fee:'Free to register · ₹750 per finalist team',brief:'Build a working prototype during a 24-hour campus hackathon in Surat.',
    steps:'Select a published problem, register on Unstop and submit your idea using the official template and a short video. Only finalists pay the team fee.'}
}

export function enrich(event){
  const known=Object.hasOwn(programmes,event.id)?programmes[event.id]:{}
  const row={...event,...known}
  if(!row.region && row.mode!=='Online')row.region=venues.find(([,pattern])=>pattern.test(row.city||''))?.[0]||''
  if(row.category==='Government')row.governmentRole='Government-led'
  if(row.source==='https://junction2027.aidnagpur.in/'){
    row.governmentRole='Public-sector partner'
    row.agency='Nagpur Metro · Public-sector problem statements'
    row.brief='Build a solution for a Vidarbha public service or industry challenge. Shortlisted teams build on a moving metro train before the final.'
    row.eventDates='25 December 2026 · Metro round, 9–10 January 2027 · Final'
  }
  if(known.brief && row.note?.startsWith('Check the organizer'))delete row.note
  return row
}

// Closed calls have no application action. Keep their evidence accessible even if
// the upstream portal is temporarily offline.
export const history=[
  {title:'HackTheHurdle 2026',org:'Savli Technology and Business Incubator · Gujarat DST',region:'Gujarat',
    deadline:'2026-12-13',note:'Applicants across Gujarat chose their nearest Regional Innovation Cell. The STBI office is in Manjusar, Vadodara. The state extended the deadline from 1 to 13 December.',
    url:'https://www.stbi.gujarat.gov.in/Index.aspx?MenuId=111&Redirect=5',
    alternate:'https://internshala.com/competitions/hackthehurdle-2026/'},
  {title:'Seva First Innovation Challenge 2026',org:'SSIP · Government of Gujarat',region:'Gujarat',
    deadline:'2026-10-24',note:'Student registration ended in October. The state final took place at Mahatma Mandir in Gandhinagar in November.',
    url:'https://www.sfic.co.in/importantdate.php',alternate:'https://www.ssipgujarat.in/hackathon.php'},
  {title:'Odisha Energy Innovation Challenge & Hackathon 2027',org:'Energy Department, Government of Odisha · PanIIT Alumni India',region:'Odisha',
    deadline:'2026-12-15',note:'Registration for the 2027 edition closed in December.',
    url:'https://unstop.com/hackathons/odisha-energy-innovation-challenge-hackathon-2027-odisha-energy-innovation-challange-hackathon-2027-paniit-al-1836876'}
]
