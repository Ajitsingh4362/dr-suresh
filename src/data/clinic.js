// The clinic's Name, Address, Phone (NAP) — ONE source for the footer,
// contact page, service pages and structured data, so they always match
// exactly (Google compares them with the Google Business Profile).
export const NAP = {
  name: 'Usha Multi Speciality Dental Clinic',
  street: 'Near Bhawdepur Chowk, Shiv Mandir, Mata Vaishno Mandir Road, Bhavdepur',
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
  // TODO(client): Google Business Profile URL + Facebook/Instagram/YouTube
  // links, for schema "sameAs".
  sameAs: [],
}
