/**
 * Fictional demo data for local development and demos.
 * Every name, ID, phone number and address below is invented; emails use the
 * reserved example.org / example.com domains so nothing can reach a real inbox.
 */

export type DemoStatus = 'pending' | 'verified' | 'rejected';

export interface DemoOrg {
  email: string;
  contactName: string;
  phone: string;
  org: {
    type: 'ngo' | 'orphanage' | 'individual';
    name: string;
    registrationNo: string | null;
    city: string;
    description: string;
    serviceCities: string[];
    website: string | null;
    address: { line1: string; landmark: string | null; pincode: string };
    /** Category names (parents or children) this organization accepts. */
    categories: string[];
    status: DemoStatus;
    rejectionReason?: string;
  };
}

export const DEMO_ORGS: DemoOrg[] = [
  {
    email: 'demo.neemtree@example.org',
    contactName: 'Lakshmi Narayan',
    phone: '+919000000101',
    org: {
      type: 'ngo',
      name: 'Neem Tree Community Trust',
      registrationNo: 'KA/2016/0000101',
      city: 'Bengaluru',
      description:
        'We run weekend clothing banks in three Bengaluru neighbourhoods and pass household essentials to families moving out of temporary shelters.',
      serviceCities: ['Bengaluru'],
      website: 'https://neemtree.example.org',
      address: { line1: '14, 2nd Cross, Jayanagar 4th Block', landmark: 'Near the public library', pincode: '560011' },
      categories: ['Clothes', 'Kitchenware', 'Bedding & Linen'],
      status: 'verified',
    },
  },
  {
    email: 'demo.littlelanterns@example.org',
    contactName: 'Joseph Mathew',
    phone: '+919000000102',
    org: {
      type: 'orphanage',
      name: "Little Lanterns Children's Home",
      registrationNo: 'KA/2012/0000102',
      city: 'Mysuru',
      description:
        'A home for 40 children aged 4 to 17. We welcome kids’ clothes, school supplies, books and toys in good condition.',
      serviceCities: ['Mysuru'],
      website: null,
      address: { line1: '7, Temple Road, Vontikoppal', landmark: null, pincode: '570002' },
      categories: ['Kids', 'Books & Stationery', 'Toys', 'Footwear'],
      status: 'verified',
    },
  },
  {
    email: 'demo.deccanwarmth@example.org',
    contactName: 'Farah Siddiqui',
    phone: '+919000000103',
    org: {
      type: 'ngo',
      name: 'Deccan Warmth Foundation',
      registrationNo: 'TG/2019/0000103',
      city: 'Hyderabad',
      description:
        'Every winter we distribute blankets and warm clothing to night-shelter residents and construction workers across Hyderabad.',
      serviceCities: ['Hyderabad', 'Secunderabad'],
      website: 'https://deccanwarmth.example.org',
      address: { line1: '3-6-112, Himayatnagar Main Road', landmark: 'Opposite the bus depot', pincode: '500029' },
      categories: ['Winter Wear', 'Bedding & Linen', 'Men', 'Women'],
      status: 'verified',
    },
  },
  {
    email: 'demo.marinashore@example.org',
    contactName: 'Priya Venkatesan',
    phone: '+919000000104',
    org: {
      type: 'ngo',
      name: 'Marina Shore Shelter Trust',
      registrationNo: 'TN/2021/0000104',
      city: 'Chennai',
      description:
        'We help fishing families rebuild homes after floods with furniture, utensils and small appliances.',
      serviceCities: ['Chennai'],
      website: null,
      address: { line1: '22, Beach Road, Santhome', landmark: null, pincode: '600004' },
      categories: ['Household Items'],
      status: 'pending',
    },
  },
  {
    email: 'demo.sahyadri@example.org',
    contactName: 'Aniket Kulkarni',
    phone: '+919000000105',
    org: {
      type: 'ngo',
      name: 'Sahyadri Share Circle',
      registrationNo: 'MH/2020/0000105',
      city: 'Pune',
      description: 'Volunteers who collect and sort donated clothes for tribal schools in the Western Ghats.',
      serviceCities: ['Pune', 'Lonavala'],
      website: null,
      address: { line1: '41, Karve Road, Erandwane', landmark: 'Next to the petrol pump', pincode: '411004' },
      categories: ['Clothes', 'Books & Stationery'],
      status: 'pending',
    },
  },
  {
    email: 'demo.kaveri@example.org',
    contactName: 'Meenakshi Gowda',
    phone: '+919000000106',
    org: {
      type: 'individual',
      name: 'Kaveri Family Support',
      registrationNo: null,
      city: 'Bengaluru',
      description: 'Collecting essentials for a family of five who lost their belongings in a house fire.',
      serviceCities: ['Bengaluru'],
      website: null,
      address: { line1: '9, 5th Main, Rajajinagar', landmark: null, pincode: '560010' },
      categories: ['Clothes', 'Kitchenware'],
      status: 'rejected',
      rejectionReason:
        'We could not confirm the situation from the details given. Please add a short description of who will receive the items and a contact we can call.',
    },
  },
];

export interface DemoDonor {
  email: string;
  name: string;
  phone: string;
  addresses: { label: 'Home' | 'Work' | 'Other'; line1: string; landmark: string | null; city: string; pincode: string; isDefault: boolean }[];
}

export const DEMO_DONORS: DemoDonor[] = [
  {
    email: 'demo.donor.kavya@example.com',
    name: 'Kavya Rao',
    phone: '+919000000201',
    addresses: [
      { label: 'Home', line1: '18, 8th Main, Indiranagar', landmark: 'Behind the metro station', city: 'Bengaluru', pincode: '560038', isDefault: true },
      { label: 'Work', line1: '4th Floor, 61 Residency Road', landmark: null, city: 'Bengaluru', pincode: '560025', isDefault: false },
    ],
  },
  {
    email: 'demo.donor.imran@example.com',
    name: 'Imran Shaikh',
    phone: '+919000000202',
    addresses: [
      { label: 'Home', line1: '12, Baner Road, Aundh', landmark: null, city: 'Pune', pincode: '411007', isDefault: true },
    ],
  },
];
