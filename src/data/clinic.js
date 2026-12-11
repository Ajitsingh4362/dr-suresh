// The clinic's Name, Address, Phone (NAP) — ONE source for the footer,
// contact page, service pages and structured data, so they always match
// exactly (Google compares them with the Google Business Profile).
export const NAP = {
  name: 'Usha Multi Speciality Dental Clinic',
  street: 'Mata Vaishno Mandir Road, Bhavdepur Chowk (near Shankar Mandir)', // as printed on the clinic's prescription pad
  locality: 'Sitamarhi',
  region: 'Bihar',
  postalCode: '843302',
  country: 'IN',
  phoneDisplay: '+91 89873 67274',
  phoneE164: '+918987367274',
  whatsapp: '918987367274',
  email: 'ushadentalclinic@gmail.com',
  get addressOneLine() {
    return `${this.street}, ${this.locality}, ${this.region} ${this.postalCode}`
  },
  // TODO(client): exact latitude/longitude of the clinic (from Google Maps:
  // right-click the clinic pin -> first line). Leave null until confirmed;
  // the schema only includes "geo" when both are set.
  latitude: null,
  longitude: null,
  // Google Business Profile (Maps) + later Facebook/Instagram/YouTube links,
  // for schema "sameAs". Place ID ChIJu4A_SwDx7DkRr5cpxegXiMQ; the review
  // link (/review) is set in vercel.json.
  sameAs: ['https://www.google.com/maps?cid=14161595316774213551'],
  // As stated on the About page and the clinic logo ("Estd 2010")
  established: 2010,
}

// Plain facts about the doctors, as listed on the About page. Used by the
// "Clinic at a glance" section, llms.txt and the Hindi page.
export const DOCTOR_FACTS = [
  { name: 'Dr. Suresh Kumar', qualification: 'BDS (Government Dental College & Hospital, Mumbai); PGCOI (Maulana Azad Institute of Dental Sciences, New Delhi)', role: 'Consultant Implantologist' },
  { name: 'Dr. Preeti Rajguru', qualification: 'BDS (Government Dental College & Hospital, Mumbai); MDS (Government Dental College & Research Institute, Bengaluru)', role: 'Dentist' },
]

// OPD timings — shown on the Contact page and used in the schema / llms.txt.
export const OPD_TIMINGS = [
  { day: 'Monday – Wednesday', morning: '10:00 AM – 2:00 PM', evening: '4:00 PM – 7:00 PM', open: true },
  { day: 'Thursday – Friday', morning: '10:00 AM – 2:00 PM', evening: '4:00 PM – 6:00 PM', open: true },
  { day: 'Saturday', morning: '9:00 AM – 1:00 PM', evening: 'Morning only', open: true },
  { day: 'Sunday', morning: 'Closed', evening: 'Emergency only', open: false },
]

export const AREAS_SERVED = ['Sitamarhi', 'Bhavdepur', 'Dumra', 'Riga', 'Pupri', 'Bairgania']
