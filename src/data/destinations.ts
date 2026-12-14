import { ConsultationIntake } from '../types/consultant';

export const SINGAPORE_IMAGE = '/src/assets/images/singapore_skyline_bay_1797235764714.jpg';

export const INTEREST_OPTIONS: string[] = [
  'Iconic Landmarks',
  'Family Theme Parks',
  'Heritage & Culture',
  'Indian / Vegetarian Dining',
  'Shopping & Local Markets',
  'Waterfront & Skyline Views',
  'Desert & Nature Reserves',
  'Public Transit & Walkability',
];

export const SAMPLE_PRESETS: Array<{ label: string; intake: ConsultationIntake }> = [
  {
    label: 'Indian Family · Singapore',
    intake: {
      destination: 'Singapore',
      audience: 'Indian Travellers & Families',
      travelersCount: 2,
      childrenCount: 2,
      startDate: '2027-05-12',
      endDate: '2027-05-17',
      departureCity: 'Bengaluru, India',
      budgetAmount: '280000',
      budgetCurrency: 'INR',
      budgetTier: 'Mid-Range Comfort',
      interests: ['Family Theme Parks', 'Indian / Vegetarian Dining', 'Iconic Landmarks'],
      dietaryOrNotes: 'Pure vegetarian meals preferred; traveling with kids aged 7 and 11.',
    },
  },
  {
    label: 'Couples · Dubai',
    intake: {
      destination: 'Dubai',
      audience: 'Couples',
      travelersCount: 2,
      childrenCount: 0,
      startDate: '2027-02-10',
      endDate: '2027-02-15',
      departureCity: 'Mumbai, India',
      budgetAmount: '2800',
      budgetCurrency: 'USD',
      budgetTier: 'Luxury / Premium',
      interests: ['Waterfront & Skyline Views', 'Desert & Nature Reserves', 'Heritage & Culture'],
      dietaryOrNotes: 'Prefer boutique atmosphere and scenic evening dining.',
    },
  },
  {
    label: 'Solo · SG + DXB',
    intake: {
      destination: 'Singapore + Dubai',
      audience: 'Solo Travellers',
      travelersCount: 1,
      childrenCount: 0,
      startDate: '',
      endDate: '',
      departureCity: '',
      budgetAmount: '1800',
      budgetCurrency: 'USD',
      budgetTier: 'Value / Budget',
      interests: ['Public Transit & Walkability', 'Heritage & Culture', 'Shopping & Local Markets'],
      dietaryOrNotes: 'Flexible 8-day split; open to checking missing dates and transit efficiency.',
    },
  },
];

export const DEFAULT_INTAKE: ConsultationIntake = {
  destination: 'Singapore',
  audience: 'Indian Travellers & Families',
  travelersCount: 2,
  childrenCount: 0,
  startDate: '',
  endDate: '',
  departureCity: '',
  budgetAmount: '',
  budgetCurrency: 'USD',
  budgetTier: 'Mid-Range Comfort',
  interests: ['Iconic Landmarks', 'Heritage & Culture'],
  dietaryOrNotes: '',
};
