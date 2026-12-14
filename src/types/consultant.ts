export type DestinationChoice = 'Singapore' | 'Dubai' | 'Singapore + Dubai';

export type AudienceProfile =
  | 'Couples'
  | 'Indian Travellers & Families'
  | 'Solo Travellers';

export type BudgetTier = 'Value / Budget' | 'Mid-Range Comfort' | 'Luxury / Premium';

export interface ConsultationIntake {
  destination: DestinationChoice;
  audience: AudienceProfile;
  travelersCount: number;
  childrenCount: number;
  startDate: string;
  endDate: string;
  departureCity: string;
  budgetAmount: string;
  budgetCurrency: 'USD' | 'INR' | 'SGD' | 'AED';
  budgetTier: BudgetTier;
  interests: string[];
  dietaryOrNotes: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface RagCitation {
  docTitle: string;
  destinationTag: 'Singapore' | 'Dubai' | 'General';
  score: number;
  excerpt: string;
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
  sources?: GroundingSource[];
  ragCitations?: RagCitation[];
  timestamp: string;
}

export interface SavedConsultation {
  id: string;
  title: string;
  intake: ConsultationIntake;
  turns: ChatTurn[];
  updatedAt: string;
}

export interface RagDocument {
  docId: string;
  title: string;
  destinationTag: 'Singapore' | 'Dubai' | 'General';
  fileName: string;
  chunkCount: number;
  uploadedByEmail: string;
  createdAt: string;
}

export interface RagSearchMatch {
  chunkId: string;
  docTitle: string;
  destinationTag: 'Singapore' | 'Dubai' | 'General';
  score: number;
  text: string;
}
