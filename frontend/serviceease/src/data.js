export const categories = [
  { id: "home", label: "Home services", icon: "Home", tint: "lavender" },
  { id: "beauty", label: "Beauty", icon: "Sparkles", tint: "rose" },
  { id: "education", label: "Education", icon: "GraduationCap", tint: "blue" },
  { id: "maintenance", label: "Maintenance", icon: "Wrench", tint: "amber" },
  { id: "healthcare", label: "Healthcare", icon: "HeartPulse", tint: "mint" },
  { id: "fitness", label: "Fitness", icon: "Dumbbell", tint: "peach" }
];

export const providers = [
  {
    id: "p-01",
    name: "Aarav Home Care",
    category: "home",
    service: "Home cleaning",
    description: "A sample home-cleaning provider for exploring the demo booking flow.",
    price: 799,
    rating: 4.9,
    reviews: 128,
    distance: 1.2,
    eta: 35,
    available: true,
    color: "violet",
    position: [12.9719, 77.6012],
    initials: "AC"
  },
  {
    id: "p-02",
    name: "BrightFix Services",
    category: "maintenance",
    service: "AC repair",
    description: "A sample maintenance provider. No real technicians or appointments are connected.",
    price: 599,
    rating: 4.8,
    reviews: 96,
    distance: 2.1,
    eta: 45,
    available: true,
    color: "blue",
    position: [12.9654, 77.5946],
    initials: "BF"
  },
  {
    id: "p-03",
    name: "Glow & Co Studio",
    category: "beauty",
    service: "At-home beauty",
    description: "An illustrative beauty-service listing for testing provider selection.",
    price: 999,
    rating: 4.9,
    reviews: 74,
    distance: 3.4,
    eta: 55,
    available: false,
    color: "rose",
    position: [12.9781, 77.612],
    initials: "GC"
  },
  {
    id: "p-04",
    name: "LearnLoop Tutors",
    category: "education",
    service: "One-to-one tutoring",
    description: "A demo tutoring provider. Tutor profiles and lesson availability are simulated.",
    price: 499,
    rating: 4.7,
    reviews: 52,
    distance: 2.8,
    eta: 60,
    available: true,
    color: "amber",
    position: [12.9569, 77.6044],
    initials: "LL"
  },
  {
    id: "p-05",
    name: "CareCircle Wellness",
    category: "healthcare",
    service: "Wellness consultation",
    description: "A non-clinical sample wellness listing. No medical services are being offered.",
    price: 899,
    rating: 4.8,
    reviews: 61,
    distance: 4.3,
    eta: 70,
    available: true,
    color: "mint",
    position: [12.9824, 77.5891],
    initials: "CC"
  },
  {
    id: "p-06",
    name: "MoveWell Fitness",
    category: "fitness",
    service: "Personal training",
    description: "A demo fitness provider used only to demonstrate search and booking.",
    price: 699,
    rating: 4.6,
    reviews: 88,
    distance: 1.7,
    eta: 40,
    available: true,
    color: "peach",
    position: [12.9683, 77.616],
    initials: "MW"
  },
  {
    id: "p-07",
    name: "HandyHive Home",
    category: "home",
    service: "Plumbing help",
    description: "An illustrative home-service provider with sample price and review data.",
    price: 449,
    rating: 4.7,
    reviews: 43,
    distance: 3.1,
    eta: 50,
    available: true,
    color: "violet",
    position: [12.9509, 77.5922],
    initials: "HH"
  },
  {
    id: "p-08",
    name: "FixPoint Works",
    category: "maintenance",
    service: "Electrical repair",
    description: "A sample electrical-repair listing. No service area has been verified.",
    price: 549,
    rating: 4.8,
    reviews: 67,
    distance: 3.8,
    eta: 65,
    available: true,
    color: "blue",
    position: [12.9886, 77.6067],
    initials: "FP"
  }
];

export const demoBookings = [
  {
    id: "SE-DEMO-4821",
    providerId: "p-02",
    status: "On the way",
    date: "2026-10-16",
    slot: "10:00 AM – 12:00 PM",
    address: "Demo address · Bengaluru",
    updated: "Just now · simulated",
    demo: true
  },
  {
    id: "SE-DEMO-3795",
    providerId: "p-01",
    status: "Completed",
    date: "2026-10-10",
    slot: "2:00 PM – 4:00 PM",
    address: "Demo address · Bengaluru",
    updated: "Completed · simulated",
    demo: true,
    rating: null
  }
];

export const bookingStatuses = ["Booking confirmed", "Provider assigned", "On the way", "Arrived", "Completed"];

const searchStopWords = new Set([
  "a", "an", "and", "at", "can", "for", "find", "get", "help", "i", "in",
  "looking", "me", "my", "near", "of", "please", "service", "services", "show",
  "the", "to", "want", "what", "with"
]);

const categorySearchTerms = {
  home: ["house", "cleaner", "cleaning", "plumber", "plumbing", "handyman"],
  beauty: ["salon", "makeup", "hair", "spa"],
  education: ["tutor", "tutoring", "teacher", "lesson", "class"],
  maintenance: ["repair", "ac", "electrical", "electrician", "technician", "appliance"],
  healthcare: ["health", "wellness", "consultation"],
  fitness: ["trainer", "workout", "gym", "exercise"]
};

function searchTokens(value) {
  return value.toLowerCase().match(/[a-z0-9]+/g)?.filter((token) => token.length > 1 && !searchStopWords.has(token)) ?? [];
}

function providerSearchText(provider) {
  const category = categories.find((entry) => entry.id === provider.category);
  return [
    provider.name,
    provider.service,
    category?.label ?? "",
    ...(categorySearchTerms[provider.category] ?? [])
  ].join(" ").toLowerCase();
}

function providerSearchScore(provider, tokens) {
  const text = providerSearchText(provider);
  return tokens.reduce((score, token) => score + Number(text.includes(token)), 0);
}

export function searchProviders(list, query = "") {
  const tokens = searchTokens(query);
  if (!tokens.length) return [...list];
  return list.filter((provider) => providerSearchScore(provider, tokens) > 0);
}

export function rankProviders(list, query = "") {
  const tokens = searchTokens(query);
  return [...list].sort((a, b) => {
    const aMatch = providerSearchScore(a, tokens);
    const bMatch = providerSearchScore(b, tokens);
    return Number(b.available) - Number(a.available)
      || bMatch - aMatch
      || b.rating - a.rating
      || a.distance - b.distance;
  });
}
