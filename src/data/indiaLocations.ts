export interface IndiaStateInfo {
  name: string;
  type: 'State' | 'Union Territory';
  districts: string[];
}

export const INDIA_REGIONS: IndiaStateInfo[] = [
  { name: 'Andhra Pradesh', type: 'State', districts: ['Visakhapatnam', 'Vijayawada (NTR)', 'Guntur', 'Tirupati', 'Nellore', 'Kurnool', 'Rajahmundry', 'Kakinada'] },
  { name: 'Arunachal Pradesh', type: 'State', districts: ['Itanagar', 'Tawang', 'Pasighat', 'Ziro', 'Naharlagun', 'Bomdila'] },
  { name: 'Assam', type: 'State', districts: ['Kamrup Metropolitan (Guwahati)', 'Dibrugarh', 'Silchar (Cachar)', 'Jorhat', 'Tezpur', 'Nagaon', 'Tinsukia'] },
  { name: 'Bihar', type: 'State', districts: ['Patna', 'Gaya', 'Muzaffarpur', 'Bhagalpur', 'Darbhanga', 'Purnia', 'Nalanda', 'Begusarai'] },
  { name: 'Chhattisgarh', type: 'State', districts: ['Raipur', 'Bilaspur', 'Durg (Bhilai)', 'Korba', 'Jagdalpur (Bastar)', 'Rajnandgaon'] },
  { name: 'Goa', type: 'State', districts: ['North Goa (Panaji)', 'South Goa (Margao)', 'Vasco da Gama', 'Mapusa'] },
  { name: 'Gujarat', type: 'State', districts: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Gandhinagar', 'Bhavnagar', 'Jamnagar', 'Junagadh'] },
  { name: 'Haryana', type: 'State', districts: ['Gurugram', 'Faridabad', 'Panipat', 'Ambala', 'Hisar', 'Rohtak', 'Karnal', 'Panchkula'] },
  { name: 'Himachal Pradesh', type: 'State', districts: ['Shimla', 'Kangra (Dharamshala)', 'Kullu', 'Mandi', 'Solan', 'Bilaspur', 'Hamirpur'] },
  { name: 'Jharkhand', type: 'State', districts: ['Ranchi', 'East Singhbhum (Jamshedpur)', 'Dhanbad', 'Bokaro', 'Hazaribagh', 'Deoghar'] },
  { name: 'Karnataka', type: 'State', districts: ['Bengaluru Urban', 'Mysuru', 'Dakshina Kannada (Mangaluru)', 'Hubballi-Dharwad', 'Belagavi', 'Kalaburagi', 'Shivamogga', 'Udupi'] },
  { name: 'Kerala', type: 'State', districts: ['Thiruvananthapuram', 'Ernakulam (Kochi)', 'Kozhikode', 'Thrissur', 'Kollam', 'Kottayam', 'Alappuzha', 'Kannur'] },
  { name: 'Madhya Pradesh', type: 'State', districts: ['Bhopal', 'Indore', 'Jabalpur', 'Gwalior', 'Ujjain', 'Sagar', 'Rewa', 'Satna'] },
  { name: 'Maharashtra', type: 'State', districts: ['Mumbai City', 'Mumbai Suburban', 'Pune', 'Nagpur', 'Thane', 'Nashik', 'Chhatrapati Sambhajinagar', 'Kolhapur', 'Solapur'] },
  { name: 'Manipur', type: 'State', districts: ['Imphal West', 'Imphal East', 'Thoubal', 'Bishnupur', 'Churachandpur'] },
  { name: 'Meghalaya', type: 'State', districts: ['East Khasi Hills (Shillong)', 'West Garo Hills (Tura)', 'Ri-Bhoi', 'Jaintia Hills'] },
  { name: 'Mizoram', type: 'State', districts: ['Aizawl', 'Lunglei', 'Champhai', 'Kolasib', 'Serchhip'] },
  { name: 'Nagaland', type: 'State', districts: ['Kohima', 'Dimapur', 'Mokokchung', 'Wokha', 'Zunheboto'] },
  { name: 'Odisha', type: 'State', districts: ['Khordha (Bhubaneswar)', 'Cuttack', 'Puri', 'Sambalpur', 'Rourkela (Sundargarh)', 'Ganjam (Berhampur)', 'Balasore'] },
  { name: 'Punjab', type: 'State', districts: ['Ludhiana', 'Amritsar', 'Jalandhar', 'Patiala', 'SAS Nagar (Mohali)', 'Bathinda', 'Pathankot'] },
  { name: 'Rajasthan', type: 'State', districts: ['Jaipur', 'Jodhpur', 'Udaipur', 'Kota', 'Ajmer', 'Bikaner', 'Alwar', 'Bhilwara'] },
  { name: 'Sikkim', type: 'State', districts: ['Gangtok', 'Namchi', 'Gyalshing', 'Mangan', 'Pakyong'] },
  { name: 'Tamil Nadu', type: 'State', districts: ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tirunelveli', 'Vellore', 'Erode', 'Kanchipuram'] },
  { name: 'Telangana', type: 'State', districts: ['Hyderabad', 'Rangareddy', 'Medchal-Malkajgiri', 'Warangal', 'Nizamabad', 'Khammam', 'Karimnagar'] },
  { name: 'Tripura', type: 'State', districts: ['West Tripura (Agartala)', 'Gomati', 'South Tripura', 'North Tripura'] },
  { name: 'Uttar Pradesh', type: 'State', districts: ['Lucknow', 'Gautam Buddha Nagar (Noida)', 'Ghaziabad', 'Kanpur Nagar', 'Varanasi', 'Prayagraj', 'Agra', 'Meerut', 'Gorakhpur'] },
  { name: 'Uttarakhand', type: 'State', districts: ['Dehradun', 'Haridwar', 'Nainital (Haldwani)', 'Udham Singh Nagar', 'Almora', 'Rishikesh (Tehri)'] },
  { name: 'West Bengal', type: 'State', districts: ['Kolkata', 'North 24 Parganas', 'South 24 Parganas', 'Howrah', 'Darjeeling (Siliguri)', 'Paschim Bardhaman (Durgapur)', 'Hooghly'] },
  // 8 Union Territories
  { name: 'Andaman and Nicobar Islands', type: 'Union Territory', districts: ['South Andaman (Sri Vijaya Puram)', 'North & Middle Andaman', 'Nicobar'] },
  { name: 'Chandigarh', type: 'Union Territory', districts: ['Chandigarh'] },
  { name: 'Dadra and Nagar Haveli and Daman and Diu', type: 'Union Territory', districts: ['Daman', 'Diu', 'Dadra and Nagar Haveli (Silvassa)'] },
  { name: 'Delhi (NCT)', type: 'Union Territory', districts: ['New Delhi', 'Central Delhi', 'South Delhi', 'South West Delhi', 'North Delhi', 'East Delhi', 'West Delhi', 'North West Delhi'] },
  { name: 'Jammu and Kashmir', type: 'Union Territory', districts: ['Srinagar', 'Jammu', 'Anantnag', 'Baramulla', 'Budgam', 'Udhampur'] },
  { name: 'Ladakh', type: 'Union Territory', districts: ['Leh', 'Kargil'] },
  { name: 'Lakshadweep', type: 'Union Territory', districts: ['Kavaratti', 'Agatti', 'Minicoy'] },
  { name: 'Puducherry', type: 'Union Territory', districts: ['Puducherry', 'Karaikal', 'Mahe', 'Yanam'] },
];

export const ALL_INDIA_STATE_NAMES = INDIA_REGIONS.map((r) => r.name);

export function getDistrictsForState(stateName: string): string[] {
  const found = INDIA_REGIONS.find(
    (r) => r.name.toLowerCase() === stateName.trim().toLowerCase()
  );
  return found ? found.districts : [];
}

/**
 * Validates Indian 10-digit mobile numbers (optional +91 / 0 prefix) starting with 6-9.
 */
export function isValidIndianMobile(value: string, required = true): boolean {
  const cleaned = value.trim();
  if (!cleaned) return !required;
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 10) {
    return /^[6-9]\d{9}$/.test(digits);
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return /^[6-9]\d{9}$/.test(digits.slice(2));
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return /^[6-9]\d{9}$/.test(digits.slice(1));
  }
  return false;
}

/**
 * Normalizes an Indian mobile number to "+91 XXXXX XXXXX" display format.
 */
export function formatIndianMobile(value: string): string {
  const digits = value.replace(/\D/g, '');
  let core = digits;
  if (digits.length === 12 && digits.startsWith('91')) core = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) core = digits.slice(1);
  if (core.length === 10) {
    return `+91 ${core.slice(0, 5)} ${core.slice(5)}`;
  }
  return value.trim();
}
