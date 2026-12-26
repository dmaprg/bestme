import type { galleryTemplates, Resume } from './resume'

type GalleryId = (typeof galleryTemplates)[number]['id']

type Profile = {
  name: string
  title: string
  city: string
  summary: string
  skills: string[]
  current: [string, string, string]
  previous: [string, string, string]
  earlier: [role: string, company: string, highlight: string, second: string]
  education: [degree: string, school: string, project: string, distinction: string]
  phone: string
  promotion: string
  contribution: string
  previousResult: string
}

const profiles: Record<GalleryId, Profile> = {
  classic: {
    name: 'Tessa Lin', title: 'Senior Accountant', city: 'Madison, WI',
    summary: 'Cost accountant for small manufacturers with three to five production lines. I help plant leads spot waste by tracing purchase price and yield variances back to individual batches.',
    skills: ['Cost accounting', 'NetSuite', 'Power Query', 'Month-end close', 'Inventory valuation', 'GAAP'],
    current: ['Finch Bend Ceramics', 'Shortened the close from nine days to six by matching receiving records to supplier invoices daily.', 'Rebuilt standard costs for 420 items after a kiln upgrade changed firing times.'],
    contribution: 'Presented a monthly scrap report that helped supervisors cut glaze losses by $38,000 a year.',
    previous: ['Staff Accountant', 'Hartwell Millwork', 'Reconciled inventory and work in progress across two plants with $14M in annual sales.'],
    previousResult: 'Trained eight shift leads to run cycle counts without interrupting the production schedule.',
    earlier: ['Accounting Assistant', 'Fox Run Fixtures', 'Processed 180 invoices per month and resolved quantity discrepancies with the loading dock.', 'Recovered $11,600 in unclaimed freight credits during a year-end vendor review.'],
    education: ['BBA, Accounting', 'Badger Lake College', 'Compared job costing methods for a custom cabinet shop in a senior consulting project.', 'Volunteer tax preparer for two filing seasons.'],
    phone: '608-555-0132', promotion: 'Apr 2023'
  },
  modern: {
    name: 'Owen Vega', title: 'Landscape Architect', city: 'Phoenix, AZ',
    summary: 'Landscape architect specializing in shade and water conservation for school grounds. I guide districts from the first community walk-through to the end of the planting warranty.',
    skills: ['AutoCAD', 'Site grading', 'Plant selection', 'ArcGIS', 'Irrigation planning', 'Construction administration'],
    current: ['Dry Wash Studio', 'Designed shaded outdoor classrooms for seven schools serving 3,200 students.', 'Replaced turf with native planting and cut metered irrigation use by 34% at two pilot sites.'],
    contribution: 'Coordinated summer construction with principals so every courtyard reopened before fall classes.',
    previous: ['Landscape Designer', 'Ochre Trail Partners', 'Prepared permit drawings and cost estimates for a three-mile walking corridor.'],
    previousResult: 'Mapped afternoon shade at 46 bus stops to prioritize the first round of tree planting.',
    earlier: ['Design Assistant', 'Mesa Finch Planning', 'Surveyed trees and utilities for a neighborhood pocket park program.', 'Built scale models that let residents compare two accessible play area layouts.'],
    education: ['BLA, Landscape Architecture', 'Copper Mesa University', 'Designed a demonstration rain garden for the campus library plaza.', 'Received the faculty award for site design.'],
    phone: '602-555-0193', promotion: 'Jun 2022'
  },
  muse: {
    name: 'Ada Marin', title: 'Stage Actor', city: 'New York, NY',
    summary: 'Bilingual stage performer with a background in movement and improvisation. I develop new plays with independent companies and lead youth workshops.',
    skills: ['Stage movement', 'Improvisation', 'Voiceover', 'English', 'Spanish'],
    current: ['Birch Stage', 'Originated the lead role in Night Crossing for a sold-out four-week run.', 'Coached eight understudies and hosted audience discussions after weekend shows.'],
    previous: ['Ensemble Actor', 'Bay Theatre', 'Toured a contemporary comedy to 24 community venues across three states.'],
    contribution: 'Worked with the playwright on Spanish dialogue for a family drama, testing revisions in three staged readings.',
    previousResult: 'Covered two principal parts and stepped in for five performances on less than a day’s notice.',
    earlier: ['Teaching Artist', 'Lantern Steps', 'Led scene study twice a week for 18 high school students in Queens.', 'Adapted oral histories into a bilingual showcase performed for 220 family members.'],
    education: ['BFA, Acting', 'East Pier Conservatory', 'Played Antonio in a student production of Twelfth Night staged in the round.', 'Studied Linklater voice technique and ensemble improvisation.'],
    phone: '212-555-0114', promotion: 'Sep 2023'
  },
  atlas: {
    name: 'Marco Bell', title: 'Hospitality Manager', city: 'Miami, FL',
    summary: 'Guest services manager supporting independent hotels. I train multilingual teams and design welcoming experiences for conference guests.',
    skills: ['Concierge service', 'Scheduling', 'Events', 'Reservations', 'Budgeting'],
    current: ['Blue Palm Hotel', 'Raised guest satisfaction from 88% to 96% across 165 rooms.', 'Introduced mobile check-in and shortened the average arrival queue by six minutes.'],
    previous: ['Bar Supervisor', 'Cove Terrace', 'Led a team of 12 and developed a seasonal menu with local suppliers.'],
    contribution: 'Staggered arrival times with tour operators to accommodate groups of up to 120 without adding desk shifts.',
    previousResult: 'Introduced weekly stock counts and cut beverage waste by $1,800 per quarter.',
    earlier: ['Guest Services Agent', 'Pelican Palm Inn', 'Handled late arrivals and room changes at a 92-room waterfront hotel.', 'Compiled a bilingual guide to local transit and accessible beaches for the concierge desk.'],
    education: ['BS, Hospitality Management', 'Coral Reach College', 'Planned a dinner for 160 alumni on a $7,500 budget.', 'Completed a rotating internship in rooms and banquets.'],
    phone: '305-555-0168', promotion: 'Jan 2022'
  },
  mosaic: {
    name: 'Ari Lane', title: 'UX Designer', city: 'Victoria, BC',
    summary: 'Product designer helping commuters plan accessible trips. I combine field observation, service maps and prototypes to test new ideas with riders.',
    skills: ['Figma', 'Usability studies', 'Prototyping', 'Journey mapping'],
    current: ['Ride Route', 'Redesigned journey search to surface step-free routes on the first screen.', 'Ran 32 rider interviews and improved trip completion by 19%.'],
    previous: ['Design Researcher', 'Kind City', 'Mapped transfers across 35 stations and published a guide for first-time riders.'],
    contribution: 'Tested service alerts with screen reader users before launching live elevator outage notices.',
    previousResult: 'Persuaded two agencies to use consistent stop names after observing missed connections on night routes.',
    earlier: ['Junior Designer', 'Seaport Wayfinding', 'Prototyped ticket kiosk screens for three ferry terminals.', 'Cut purchase time by 24 seconds in timed trials by grouping fares by destination.'],
    education: ['BDes, Interaction Design', 'Strait Arts College', 'Built a tactile campus map with the student access office.', 'Exhibited a low-vision trip planner at the senior show.'],
    phone: '250-555-0155', promotion: 'Mar 2023'
  },
  pulse: {
    name: 'Zoe Watts', title: 'Registered Nurse', city: 'Edmonton, AB',
    summary: 'Community nurse focused on continuity of care. I coordinate follow-up visits with families and help patients navigate local support services.',
    skills: ['Patient advocacy', 'Care planning', 'Chart review', 'Mentoring'],
    current: ['Meadow Clinic', 'Coordinated follow-up appointments for 80 families each month.', 'Piloted translated appointment reminders and reduced missed visits by 21%.'],
    previous: ['Staff Nurse', 'Hilltop Centre', 'Mentored six new colleagues and introduced a structured handover checklist.'],
    contribution: 'Set up a weekly case review with social workers to find transportation for patients missing appointments.',
    previousResult: 'Worked with interpreters to create discharge materials in the five languages most requested by families.',
    earlier: ['Registered Nurse', 'Ridgeway Lodge', 'Coordinated care conferences for a 28-bed residential unit.', 'Created a family orientation session that became part of the admission routine.'],
    education: ['BSc, Nursing', 'North Bend University', 'Completed a 340-hour community placement with a rural outreach team.', 'Served as student representative on the clinical education committee.'],
    phone: '780-555-0143', promotion: 'Aug 2021'
  },
  prism: {
    name: 'Jules Ford', title: 'Creative Producer', city: 'Los Angeles, CA',
    summary: 'Producer bringing independent artists and brand teams together for digital campaigns. I manage production from the first brief through delivery.',
    skills: ['Storyboards', 'Casting', 'Production design', 'Premiere Pro', 'Color grading'],
    current: ['Split Light Media', 'Delivered a six-part documentary series with a crew of 18 across four cities.', 'Negotiated location partnerships that reduced shoot expenses by $24,000.'],
    previous: ['Assistant Producer', 'Orange Kite', 'Managed releases, schedules and review cycles for 40 short-form advertisements.'],
    contribution: 'Kept a $620,000 production within budget by sharing travel and equipment between two location units.',
    previousResult: 'Introduced time-coded client notes that eliminated a full review round on most edits.',
    earlier: ['Production Coordinator', 'Fresco Yard Films', 'Booked crews, permits and rentals for music videos on budgets under $30,000.', 'Tracked music rights across a library of 90 finished spots and flagged renewals before broadcast.'],
    education: ['BA, Film Production', 'Alta Vista Arts College', 'Produced a short portrait of a family-run cinema selected for the regional student showcase.', 'Managed equipment checkout for 14 thesis crews.'],
    phone: '323-555-0172', promotion: 'May 2022'
  },
  index: {
    name: 'Remy Stone', title: 'Technical Writer', city: 'Raleigh, NC',
    summary: 'Technical writer helping developers ship their first integration. I work with engineering and support to keep examples current and searchable.',
    skills: ['Markdown', 'Git', 'OpenAPI', 'JavaScript', 'Information architecture'],
    current: ['Page Forge', 'Reorganized 260 developer guides around tasks and reduced support tickets by 17%.', 'Added automated checks for 120 code examples in the publishing pipeline.'],
    previous: ['Documentation Specialist', 'Dashlake', 'Published onboarding tutorials for a reporting platform used by 300 teams.'],
    contribution: 'Interviewed developers who abandoned setup and rewrote the quickstart around their first successful API call.',
    previousResult: 'Built a glossary with product managers to align field names in help articles, exports and reports.',
    earlier: ['Support Specialist', 'Pinwheel Metrics', 'Answered about 35 reporting questions per week and tagged recurring issues for engineering.', 'Turned the ten most common questions into searchable articles with annotated examples.'],
    education: ['BA, English', 'Red Clay College', 'Researched how page structure affects comprehension of public utility forms.', 'Edited a quarterly journal of undergraduate science writing.'],
    phone: '919-555-0123', promotion: 'Feb 2022'
  },
  harbor: {
    name: 'Maya Ellis', title: 'Product Marketing Lead', city: 'Seattle, WA',
    summary: 'I turn field research into messaging for small business software. My team works with sales and product to test every launch with real customers.',
    skills: ['Positioning', 'Customer interviews', 'Go-to-market planning', 'CRM', 'Analytics'],
    current: ['Tidepath Studio', 'Led a three-market launch that brought 820 retailers onto a new inventory platform.', 'Built a partner toolkit that cut onboarding calls by 28%.'],
    previous: ['Marketing Strategist', 'Driftwood Labs', 'Interviewed 45 merchants to redesign the trial experience and improve activation by 16%.'],
    contribution: 'Worked with finance to test a per-store price against seat pricing in 60 renewal conversations.',
    previousResult: 'Produced competitive briefs for 25 account managers using recorded win and loss interviews.',
    earlier: ['Content Specialist', 'Rainbarrel Commerce', 'Wrote a monthly field guide for 4,000 independent store owners.', 'Grew workshop attendance from 35 to 90 per session through partnerships with merchant groups.'],
    education: ['BA, Communications', 'Alder Sound University', 'Studied how shoppers interpret unit pricing at neighborhood stores.', 'Managed sponsorships for campus radio.'],
    phone: '206-555-0198', promotion: 'Oct 2022'
  },
  folio: {
    name: 'Daniel Park', title: 'Research Economist', city: 'Toronto, ON',
    summary: 'Applied economist studying housing access and regional labor markets. I build reproducible datasets and explain uncertainty to municipal decision makers.',
    skills: ['Econometrics', 'R', 'Stata', 'Survey design', 'Policy briefs'],
    current: ['Elm District Institute', 'Estimated commuting costs across 31 districts using anonymized travel surveys.', 'Published a quarterly housing affordability index with documented confidence intervals.'],
    previous: ['Research Associate', 'Westbridge Forum', 'Combined five years of rental listings into a panel for a regional planning study.'],
    contribution: 'Briefed planning staff on how shifting the survey boundary changed reported rent burdens in outer suburbs.',
    previousResult: 'Matched listings to building permits and documented the limits of using asking rents to estimate tenant costs.',
    earlier: ['Economic Analyst', 'Lakecross Planning', 'Modelled transit demand for two proposed employment centres.', 'Designed a reproducible workflow that reduced quarterly data preparation from three days to four hours.'],
    education: ['MA, Economics', 'Silver Birch University', 'Thesis: Rental turnover near new commuter rail stations, using repeat listings and census microdata.', 'Teaching assistant for two sections of introductory statistics.'],
    phone: '416-555-0187', promotion: 'Jul 2021'
  },
  relay: {
    name: 'Amara Silva', title: 'Project Manager', city: 'Austin, TX',
    summary: 'Delivery manager coordinating construction and operations teams on renewable energy projects. I specialize in keeping multi-site installations on schedule.',
    skills: ['Project planning', 'Procurement', 'Budgeting', 'Risk analysis', 'Smartsheet'],
    current: ['Sunmill Works', 'Coordinated 14 rooftop installations across three counties with a $4M capital budget.', 'Reduced inspection delays by nine days through a shared readiness checklist.'],
    previous: ['Project Coordinator', 'Blue Kiln Energy', 'Scheduled equipment deliveries for eight crews and reconciled weekly vendor invoices.'],
    contribution: 'Resequenced work during a six-week inverter shortage to keep crews productive without overtime.',
    previousResult: 'Reconciled change orders against approved drawings and caught $42,000 in duplicate charges.',
    earlier: ['Field Planner', 'Thistle Peak Electric', 'Prepared labour estimates and material lists for commercial retrofits.', 'Built a rolling four-week crew calendar that reduced subcontractor standby days by 18%.'],
    education: ['BS, Industrial Engineering', 'Barton Ridge University', 'Modelled crew routing for a municipal lighting project using a semester of field logs.', 'Led the student chapter of the operations research society.'],
    phone: '512-555-0106', promotion: 'Nov 2022'
  },
  orbit: {
    name: 'Noah Reed', title: 'Software Engineer', city: 'Vancouver, BC',
    summary: 'Frontend engineer building accessible tools for educators. I work across design systems, performance instrumentation and offline-first web applications.',
    skills: ['TypeScript', 'React', 'Node.js', 'Playwright', 'Accessibility'],
    current: ['Chalkline Learning', 'Built offline grading for 240 schools with intermittent connectivity.', 'Reduced median dashboard load time from 3.1 seconds to 1.2 seconds.'],
    previous: ['Web Developer', 'Plum Finch Digital', 'Created a keyboard-accessible component library used by six product teams.'],
    contribution: 'Added a conflict review screen so teachers could reconcile marks entered on two devices without losing comments.',
    previousResult: 'Paired with designers to check focus order and contrast before shipping each component.',
    earlier: ['Junior Developer', 'Fern Bay Interactive', 'Built responsive course pages for a network of adult learning centres.', 'Automated enrolment form tests and caught 14 regressions before release.'],
    education: ['BSc, Computer Science', 'Howe Inlet University', 'Developed an offline reading list for a rural library consortium.', 'Tutored first-year students in web programming.'],
    phone: '604-555-0118', promotion: 'Apr 2022'
  },
  quartz: {
    name: 'Inez Carter', title: 'Data Analyst', city: 'Chicago, IL',
    summary: 'Operations analyst helping warehouse managers plan inventory and staffing. I translate business questions into tested metrics and self-service reports.',
    skills: ['SQL', 'Python', 'Tableau', 'dbt', 'Forecasting'],
    current: ['Stonebeam Supply', 'Designed a demand forecast that reduced seasonal stockouts by 18% across 12 sites.', 'Replaced spreadsheet reconciliation with daily checks on 35 source tables.'],
    previous: ['Reporting Specialist', 'Loopline Freight', 'Defined delivery metrics and trained 26 dispatchers to investigate late shipments.'],
    contribution: 'Separated late receipts from picking delays in the daily dashboard so supervisors could assign extra shifts accurately.',
    previousResult: 'Found a time zone mismatch that had overstated overnight delays by 11% in two regions.',
    earlier: ['Inventory Coordinator', 'South Canal Goods', 'Tracked 3,600 products across three storage zones and organized rotating cycle counts.', 'Used order histories to move frequently paired items closer together, cutting average pick time by 8%.'],
    education: ['BS, Statistics', 'Lakeshore Heights College', 'Compared moving averages and seasonal models for predicting food pantry demand.', 'Presented findings to a coalition of five food banks.'],
    phone: '312-555-0138', promotion: 'Jun 2023'
  },
  grove: {
    name: 'Leila Brooks', title: 'Community Program Director', city: 'Ottawa, ON',
    summary: 'Public service leader managing neighborhood programs with local agencies. My work connects residents to affordable transit and practical job training.',
    skills: ['Grant writing', 'Public outreach', 'Partnerships', 'Evaluation', 'Budget oversight'],
    current: ['Maple Crossing Council', 'Expanded a transit benefit to 1,400 residents across six service districts.', 'Secured $380K in grants for evening skills workshops.'],
    previous: ['Outreach Coordinator', 'Cedar Circle Centre', 'Recruited 75 mentors and launched monthly career clinics at four libraries.'],
    contribution: 'Negotiated shared intake hours with three settlement agencies to reach residents working rotating shifts.',
    previousResult: 'Tracked referrals with partner agencies and found paid placements for 48 first-time job seekers.',
    earlier: ['Program Officer', 'Valley Link Trust', 'Administered 22 neighbourhood grants for community-led training.', 'Simplified expense reporting and brought on-time submissions from 64% to 91%.'],
    education: ['MPA, Public Administration', 'Rideau Bluffs University', 'Evaluated transit voucher uptake among part-time workers.', 'Held a graduate fellowship in municipal finance.'],
    phone: '613-555-0127', promotion: 'Mar 2021'
  },
  ledger: {
    name: 'Marcus Bennett', title: 'Corporate Counsel', city: 'Denver, CO',
    summary: 'Commercial attorney advising procurement and product teams on technology agreements. I focus on clear contract language and repeatable review processes.',
    skills: ['Commercial contracts', 'Negotiation', 'Licensing', 'Policy drafting', 'Compliance'],
    current: ['Alpine Signal Group', 'Negotiated 90 software agreements and established a standard renewal process.', 'Authored a contract playbook that reduced review turnaround from ten days to six.'],
    previous: ['Associate Attorney', 'Briar & Vale', 'Prepared due diligence summaries for 18 acquisitions in the services sector.'],
    contribution: 'Advised finance on notice periods and volume commitments during a $6M consolidation of cloud services.',
    previousResult: 'Drafted transition service agreements and coordinated signature schedules with local counsel in four states.',
    earlier: ['Junior Associate', 'Cottonwood Bench Law', 'Reviewed distribution and reseller contracts for a portfolio of regional publishers.', 'Built a clause library that helped three partners compare indemnity terms across customer agreements.'],
    education: ['JD', 'Front Mesa School of Law', 'Advised early-stage companies through the supervised entrepreneurship clinic.', 'Articles editor, Journal of Business Transactions.'],
    phone: '303-555-0169', promotion: 'Jan 2023'
  },
  ember: {
    name: 'Nina Patel', title: 'Brand Designer', city: 'Portland, OR',
    summary: 'Designer creating visual identities for independent food brands. I bring packaging, retail signage and digital campaigns together in one design system.',
    skills: ['Art direction', 'Figma', 'Typography', 'Illustration', 'Print production'],
    current: ['Claybird Creative', 'Directed a packaging refresh across 36 products and three retail channels.', 'Designed a modular label system that halved the time to launch seasonal flavors.'],
    previous: ['Visual Designer', 'Poppy Field Press', 'Partnered with illustrators on a series of 24 limited-edition retail posters.'],
    contribution: 'Supervised press checks at two printers and documented color tolerances for recycled board.',
    previousResult: 'Adapted the series for storefront windows and mobile ads while preserving type legibility at both scales.',
    earlier: ['Production Artist', 'Moss & Grain Print', 'Prepared dielines and separations for short runs of coffee bags and cartons.', 'Introduced a preflight checklist that reduced rejected proofs from nine per month to two.'],
    education: ['BFA, Graphic Design', 'Rosebank Institute of Art', 'Developed a bilingual identity and market stall kit for a growers’ cooperative.', 'Awarded a letterpress studio fellowship.'],
    phone: '503-555-0184', promotion: 'Sep 2022'
  },
  summit: {
    name: 'Julian Hayes', title: 'Director of Operations', city: 'Boston, MA',
    summary: 'Operations leader scaling regional service teams. I pair workforce planning with frontline coaching to improve customer retention and service quality.',
    skills: ['P&L management', 'Strategy', 'Hiring', 'Service design', 'Capacity planning'],
    current: ['North Arch Services', 'Managed 110 employees across five offices with an annual operating budget of $9M.', 'Improved first-visit resolution from 74% to 89% by redesigning technician dispatch.'],
    previous: ['Regional Manager', 'Beacon Grove', 'Opened two branches and trained 12 team leads in quarterly capacity planning.'],
    contribution: 'Renegotiated fleet leases and redirected $210,000 in annual savings to a paid apprenticeship program.',
    previousResult: 'Piloted Saturday appointments in three districts, raising annual contract renewals by seven percentage points.',
    earlier: ['Service Manager', 'Union Row Maintenance', 'Scheduled 28 technicians covering 160 commercial properties.', 'Introduced weekly parts reviews that cut return trips for missing supplies by a third.'],
    education: ['MBA, Operations', 'Harbour Hill School of Management', 'Led a consulting team modelling weekend demand for a regional courier network.', 'Received the faculty prize in managerial accounting.'],
    phone: '617-555-0174', promotion: 'Feb 2021'
  },
  linen: {
    name: 'Sofia Chen', title: 'Managing Editor', city: 'Calgary, AB',
    summary: 'Editor specializing in long-form reporting on science and the outdoors. I coach writers from the initial pitch through fact-checking and publication.',
    skills: ['Editing', 'Feature writing', 'Fact-checking', 'Editorial calendars', 'Audience research'],
    current: ['Prairie Lantern', 'Commissioned a 12-part series on river restoration that drew 65,000 readers.', 'Introduced a source review process for a network of 30 freelance writers.'],
    previous: ['Features Editor', 'Aspen Trail Review', 'Produced a monthly field journal and grew newsletter subscriptions by 23%.'],
    contribution: 'Managed a $240,000 freelance budget and reserved reporting funds for repeat visits to remote communities.',
    previousResult: 'Paired photographers with reporters early in the pitching process to plan seasonal field assignments.',
    earlier: ['Staff Reporter', 'Bow Valley Dispatch', 'Covered land use and public meetings for a weekly newspaper serving six towns.', 'Used municipal records to trace a decade of trail closures and published an interactive reader guide.'],
    education: ['BA, Journalism', 'Foothill Park University', 'Reported a final-year audio series on changing water access for ranchers.', 'News editor of the weekly student paper.'],
    phone: '403-555-0108', promotion: 'Aug 2022'
  }
}

// Project, earlier achievement and specialist tools are specific to each fictional career.
const portfolio: Record<GalleryId, [string, string, string, string]> = {
  atlas: [
    'Led a 12-week reopening of the east wing, sequencing room inspections with housekeeping and engineering to return 63 rooms to inventory before a citywide convention.',
    'Negotiated a shared purchasing agreement with two nearby hotels and cut annual linen spend by $19,400 while keeping a three-day reserve for peak weekends.',
    'Created bilingual recovery scripts and coached shift leads on handling overbookings. Refund requests fell from 14 to six per month over the next quarter.',
    'OPERA Cloud, STR benchmarking, Food Safety Manager'
  ],
  classic: [
    'Built a rolling 13-week cash forecast linking receivables to planned material purchases. The controller used it to renegotiate payment dates with four key suppliers.',
    'Introduced a fixed-asset register covering 78 machines and reconciled depreciation to the general ledger before the annual audit.',
    'Investigated unbilled shipments with customer service and recovered $42,000 in revenue before the quarter closed.',
    'Fixed assets, Audit preparation, Advanced Excel'
  ],
  ember: [
    'Translated the identity for a regional coffee roaster into reusable dielines for six bag sizes, checking foil registration and contrast on press with two print vendors.',
    'Tested shelf recognition with 48 shoppers. Increasing the size of the roast indicator helped shoppers identify the right blend in half the time.',
    'Built a shared library of production-ready illustrations and negotiated usage rights for retail displays in 27 independent stores.',
    'InDesign, Pantone matching, Packaging prototypes'
  ],
  folio: [
    'Designed a matched comparison of neighborhoods before and after a commuter rail expansion, reporting uncertainty intervals and sensitivity to municipal boundary changes.',
    'Documented survey weighting and suppression rules so three partner cities could publish results without exposing households in sparsely populated districts.',
    'Reconciled changes in census classifications across four survey cycles and released reusable geographic crosswalks for the policy team.',
    'Panel data, GIS, Reproducible research'
  ],
  grove: [
    'Recruited settlement agencies to run multilingual enrollment sessions in seven neighborhoods. Evening attendance rose from 22 to 61 participants per session.',
    'Implemented a quarterly grant review with service providers, reallocating unused travel funds to childcare for 84 workshop participants.',
    'Paired volunteer mentors with local employers and followed up at 90 days to measure employment outcomes rather than attendance alone.',
    'Community consultation, Logic models, Facilitation'
  ],
  harbor: [
    'Mapped customer objections from 120 sales calls to a new set of product demos. Trial customers who viewed a relevant demo converted at 1.4 times the prior rate.',
    'Coordinated a pricing study with finance and sales, testing three bundles with independent retailers before committing the next launch budget.',
    'Built the first win-loss interview program and delivered a monthly field briefing that informed two changes to the onboarding roadmap.',
    'HubSpot, Pricing research, Sales enablement'
  ],
  index: [
    'Published a migration handbook for a breaking API change, pairing each deprecated call with an executable replacement in Python and TypeScript.',
    'Coached 16 engineers on documentation reviews and introduced release gates for missing examples, reducing last-minute edits by 37%.',
    'Shadowed six onboarding sessions and used the recordings to turn a 38-step setup process into three task-based tutorials.',
    'Docs as code, JSON Schema, Accessibility reviews'
  ],
  ledger: [
    'Drafted a modular services agreement with separate schedules for hosting and consulting. Procurement could reuse terms across business units without reopening settled issues.',
    'Worked with finance to identify automatic renewals across 140 supplier agreements, giving business owners 60 days to evaluate alternatives.',
    'Prepared a closing checklist and coordinated signatures across three jurisdictions for the sale of a family-owned distribution business.',
    'Commercial diligence, SaaS licensing, Colorado Bar'
  ],
  linen: [
    'Built a field reporting fund with three partner publications, giving rural contributors access to travel reimbursement and editorial support for six long-form features.',
    'Introduced annotated manuscripts linking each factual claim to its source. The desk resolved most author queries before the first layout proof.',
    'Worked with photographers and mapmakers to produce a regional trail guide that sold through its first 4,000 copies in eight weeks.',
    'Commissioning, Copy editing, Photo direction'
  ],
  modern: [
    'Modelled afternoon shade for a 2.4-acre playground and moved seating and accessible paths to reduce exposed walking distance by 38% without adding hardscape.',
    'Specified low-water planting zones and delivered a seasonal maintenance calendar that facilities teams now use at 11 campuses.',
    'Prepared permit drawings for three pocket parks, reconciling utility easements with accessible grades and available root space.',
    'SketchUp, Shade studies, Public consultation'
  ],
  mosaic: [
    'Prototyped a disruption alert with 14 wheelchair users, then partnered with engineers to describe elevator outages in terms of affected routes and available alternatives.',
    'Created screen-reader acceptance criteria for 26 journey components and ran monthly usability reviews with the accessibility council.',
    'Compared wayfinding signs with rider language through intercept interviews, informing a revised station naming guide.',
    'WCAG, Service blueprints, Prototype testing'
  ],
  muse: [
    'Developed a bilingual solo performance from interviews with neighborhood shopkeepers. Adapted the script for three venues and a staged reading at the city arts festival.',
    'Collaborated with the movement director on a 14-minute ensemble sequence, documenting cues and transitions for the touring cast.',
    'Created an improvisation workshop for student matinees and delivered 18 sessions to groups of 20–35 students.',
    'Mezzo-soprano, Dialect coaching, Screen acting'
  ],
  orbit: [
    'Reworked a grading queue to reconcile offline edits without losing teacher comments. Added replay tests for intermittent connections and recovered 99.8% of queued updates.',
    'Introduced performance budgets in pull requests and worked with design to keep key interactions responsive on classroom laptops.',
    'Paired with designers to replace custom form widgets with native controls and documented keyboard navigation for 22 components.',
    'IndexedDB, Storybook, Web performance'
  ],
  prism: [
    'Built a production plan for a live session filmed across three venues. A shared lighting package and staggered crew calls saved two rental days.',
    'Delivered 42 platform-specific edits with separate music and caption tracks, clearing every asset before the campaign went live.',
    'Created a searchable archive of music licenses and appearance releases covering three years of commercial shoots.',
    'DaVinci Resolve, Rights clearance, Postproduction'
  ],
  pulse: [
    'Partnered with interpreters and social workers to redesign discharge education. Follow-up surveys showed that 91% of families knew whom to contact after hours.',
    'Reviewed appointment gaps at weekly team meetings and arranged community transportation for patients facing repeated access barriers.',
    'Developed a preceptor resource library and coordinated supervised orientation shifts for eight newly hired nurses.',
    'Patient education, Family advocacy, BLS'
  ],
  quartz: [
    'Compared forecast errors across 1,800 products and isolated seasonal bias in three categories. Revised reorder thresholds freed $210,000 in excess inventory.',
    'Created a weekly exception report that let planners investigate stock movements by warehouse, vendor and purchase order in one view.',
    'Worked with dispatchers to reconcile carrier timestamps and eliminated duplicate delays in the quarterly service review.',
    'Power BI, Dimensional modelling, Forecast validation'
  ],
  relay: [
    'Negotiated a staggered delivery schedule for 3,600 solar modules after a supplier delay, keeping critical crews productive without increasing site storage costs.',
    'Introduced weekly cost-to-complete reviews with site leads and closed the last six installations within 2% of approved budgets.',
    'Reconciled subcontractor change requests against drawings and field reports before submitting monthly progress claims.',
    'Critical path analysis, Change control, PMP'
  ],
  summit: [
    'Redesigned territory boundaries using travel and service data from 28,000 appointments, freeing 1,200 technician hours annually without reducing rural coverage.',
    'Established a succession program for branch supervisors. Nine associates earned promotions and first-year supervisor retention increased to 92%.',
    'Consolidated regional purchasing and introduced vendor scorecards, reducing annual equipment expenses by $310,000.',
    'Workforce forecasting, Vendor strategy, Lean operations'
  ]
}

export function templateSample(template: GalleryId): Resume {
  const { name, title, city: location, summary, skills, current, previous, earlier, education,
    phone, promotion, contribution, previousResult } = profiles[template]
  const [degree, school, ...details] = education
  const [project, outcome, prior, specialty] = portfolio[template]
  const graduate = /^(MA,|MPA,|MBA,|JD$)/.test(degree)
  return {
    template, name, title, location, summary, skills: [...skills, ...specialty.split(', ')], language: 'en',
    email: `${name.toLowerCase().replace(' ', '.')}@example.com`, phone,
    experience: [
      { role: title, company: current[0], location, startDate: promotion, endDate: 'Present', highlights: [...current.slice(1), contribution, project, outcome] },
      { role: previous[0], company: previous[1], location, startDate: 'Jul 2019', endDate: promotion, highlights: [previous[2], previousResult, prior] },
      { role: earlier[0], company: earlier[1], location, startDate: 'Sep 2016', endDate: 'Jun 2019', highlights: earlier.slice(2) }
    ],
    education: [{ degree, school, location, startDate: degree === 'JD' ? '2013' : graduate ? '2014' : '2012', endDate: '2016', details }]
  }
}
