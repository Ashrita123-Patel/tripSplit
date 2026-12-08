import type { TravelMode, TripStop } from '@/types/trip';

export interface CityInfo {
  lat: number;
  lng: number;
  places: string[];
  foods: string[];
}

export const CURATED_CITIES: Record<string, CityInfo> = {
  delhi: {
    lat: 28.6139,
    lng: 77.209,
    places: ['India Gate & Kartavya Path', 'Humayun’s Tomb', 'Chandni Chowk & Red Fort'],
    foods: ['Paranthe Wali Gali Parathas', 'Chole Bhature', 'Old Delhi Jalebi & Rabri'],
  },
  'new delhi': {
    lat: 28.6139,
    lng: 77.209,
    places: ['India Gate & Kartavya Path', 'Humayun’s Tomb', 'Lodhi Art District'],
    foods: ['Paranthe Wali Gali Parathas', 'Chole Bhature', 'Butter Chicken'],
  },
  lucknow: {
    lat: 26.8467,
    lng: 80.9462,
    places: ['Bara Imambara & Bhool Bhulaiya', 'Rumi Darwaza', 'Hazratganj & Gomti Riverfront'],
    foods: ['Tunday Kababi Galouti', 'Awadhi Lucknowi Biryani', 'Makhan Malai & Basket Chaat'],
  },
  chandigarh: {
    lat: 30.7333,
    lng: 76.7794,
    places: ['Rock Garden of Chandigarh', 'Sukhna Lake Promenade', 'Zakir Hussain Rose Garden'],
    foods: ['Amritsari Kulcha & Chole', 'Sector 17 Softy & Chaat', 'Tandoori Paneer & Lassi'],
  },
  manali: {
    lat: 32.2432,
    lng: 77.1892,
    places: ['Solang Valley', 'Old Manali Cafe Trail', 'Hadimba Devi Temple'],
    foods: ['Siddu with Ghee', 'Himalayan Trout', 'Tibetan Thukpa'],
  },
  shimla: {
    lat: 31.1048,
    lng: 77.1734,
    places: ['The Ridge & Mall Road', 'Jakhoo Temple', 'Kufri Scenic Point'],
    foods: ['Chana Madra', 'Sidu & Babru', 'Mall Road Hot Chocolate & Pastries'],
  },
  jaipur: {
    lat: 26.9124,
    lng: 75.7873,
    places: ['Amber Fort', 'Hawa Mahal', 'Nahargarh Sunset Point'],
    foods: ['Dal Baati Churma', 'Pyaaz Kachori at Rawat', 'Mawa Ghewar'],
  },
  ajmer: {
    lat: 26.4499,
    lng: 74.6399,
    places: ['Ana Sagar Lake', 'Adhai Din Ka Jhopra', 'Taragarh Fort Viewpoint'],
    foods: ['Kadhi Kachori', 'Sohan Halwa', 'Rajasthani Mirchi Vada'],
  },
  pushkar: {
    lat: 26.4897,
    lng: 74.5511,
    places: ['Pushkar Lake & Ghats', 'Brahma Temple', 'Savitri Mata Ropeway Sunset'],
    foods: ['Malpua & Rabri', 'Falafel & Laffa Rolls', 'Rose Gulkand Lassi'],
  },
  udaipur: {
    lat: 24.5854,
    lng: 73.7125,
    places: ['City Palace', 'Lake Pichola Boat Ride', 'Sajjangarh Monsoon Palace'],
    foods: ['Laal Maas / Ker Sangri', 'Dal Baati at Ambrai Ghat', 'Kullhad Coffee'],
  },
  jodhpur: {
    lat: 26.2389,
    lng: 73.0243,
    places: ['Mehrangarh Fort', 'Jaswant Thada', 'Blue City Old Town Walk'],
    foods: ['Mirchi Bada', 'Makhaniya Lassi', 'Mawa Kachori'],
  },
  jaisalmer: {
    lat: 26.9157,
    lng: 70.9083,
    places: ['Jaisalmer Sonar Fort', 'Sam Sand Dunes', 'Patwon Ki Haveli'],
    foods: ['Ker Sangri', 'Ghotua Ladoo', 'Dal Baati'],
  },
  agra: {
    lat: 27.1767,
    lng: 78.0081,
    places: ['Taj Mahal', 'Agra Fort', 'Mehtab Bagh Sunset View'],
    foods: ['Agra Petha', 'Bedai & Jalebi', 'Mughlai Mughlai Paratha'],
  },
  amritsar: {
    lat: 31.634,
    lng: 74.8723,
    places: ['Golden Temple (Harmandir Sahib)', 'Jallianwala Bagh', 'Attari-Wagah Border'],
    foods: ['Amritsari Kulcha', 'Peda Lassi', 'Makki di Roti & Sarson da Saag'],
  },
  dehradun: {
    lat: 30.3165,
    lng: 78.0322,
    places: ['Robber’s Cave (Guchhupani)', 'Forest Research Institute', 'Sahastradhara'],
    foods: ['Bun Tikki', 'Garhwali Kafuli', 'Ellora’s Stick Jaws & Plum Cake'],
  },
  mussoorie: {
    lat: 30.4598,
    lng: 78.0644,
    places: ['Gun Hill Point', 'Kempty Falls', 'Landour Bakehouse Walk'],
    foods: ['Landour Cinnamon Rolls', 'Steamed Momos', 'Garhwali Thali'],
  },
  nainital: {
    lat: 29.3919,
    lng: 79.4542,
    places: ['Naini Lake Boating', 'Snow View Point', 'Naina Devi Temple'],
    foods: ['Bal Mithai', 'Bhatt ki Churkani', 'Aloo ke Gutke'],
  },
  haridwar: {
    lat: 29.9457,
    lng: 78.1642,
    places: ['Har Ki Pauri Ganga Aarti', 'Mansa Devi Ropeway', 'Chandi Devi Temple'],
    foods: ['Aloo Puri & Kachori', 'Kullhad Lassi', 'Jalebi & Rabri'],
  },
  rishikesh: {
    lat: 30.0869,
    lng: 78.2676,
    places: ['Lakshman Jhula', 'Triveni Ghat', 'Neer Garh Waterfall'],
    foods: ['Aloo Puri', 'Ayurvedic Herbal Tea', 'Ganga-view Cafe Bowls'],
  },
  kasol: {
    lat: 32.01,
    lng: 77.315,
    places: ['Parvati River Walk', 'Chalal Village Trail', 'Kheerganga Trek Base'],
    foods: ['Shakshuka & Pita', 'Himachali Siddu', 'Israeli Cafe Desserts'],
  },
  dharamshala: {
    lat: 32.219,
    lng: 76.3234,
    places: ['McLeod Ganj & Dalai Lama Temple', 'Bhagsu Waterfall', 'Triund Ridge'],
    foods: ['Tibetan Momos & Thenthuk', 'Kangri Dham', 'Laping'],
  },
  leh: {
    lat: 34.1526,
    lng: 77.5771,
    places: ['Shanti Stupa', 'Leh Palace', 'Magnetic Hill & Sangam'],
    foods: ['Ladakhi Thukpa', 'Skyu', 'Butter Tea & Apricot Jam'],
  },
  srinagar: {
    lat: 34.0837,
    lng: 74.7973,
    places: ['Dal Lake Shikara Ride', 'Mughal Gardens (Nishat & Shalimar)', 'Shankaracharya Hill'],
    foods: ['Kashmiri Kahwa', 'Rogan Josh / Dum Aloo', 'Sheermal & Noon Chai'],
  },
  mumbai: {
    lat: 19.076,
    lng: 72.8777,
    places: ['Marine Drive', 'Gateway of India', 'Bandra Fort'],
    foods: ['Vada Pav', 'Pav Bhaji', 'Bun Maska & Irani Chai'],
  },
  pune: {
    lat: 18.5204,
    lng: 73.8567,
    places: ['Shaniwar Wada', 'Aga Khan Palace', 'Sinhagad Fort'],
    foods: ['Misal Pav', 'Vada Pav & Mastani', 'Shrewsbury Biscuits'],
  },
  goa: {
    lat: 15.2993,
    lng: 74.124,
    places: ['Chapora Fort', 'Fontainhas Latin Quarter', 'Palolem Beach'],
    foods: ['Goan Fish Curry', 'Bebinca', 'Prawn Balchao'],
  },
  bengaluru: {
    lat: 12.9716,
    lng: 77.5946,
    places: ['Cubbon Park', 'Lalbagh Botanical Garden', 'Church Street'],
    foods: ['Benne Masala Dosa', 'Filter Coffee', 'Bisi Bele Bath'],
  },
  bangalore: {
    lat: 12.9716,
    lng: 77.5946,
    places: ['Cubbon Park', 'Lalbagh Botanical Garden', 'Church Street'],
    foods: ['Benne Masala Dosa', 'Filter Coffee', 'Bisi Bele Bath'],
  },
  mysuru: {
    lat: 12.2958,
    lng: 76.6394,
    places: ['Mysore Palace', 'Chamundi Hills', 'Brindavan Gardens'],
    foods: ['Mysore Pak', 'Mysore Masala Dosa', 'Filter Coffee'],
  },
  mysore: {
    lat: 12.2958,
    lng: 76.6394,
    places: ['Mysore Palace', 'Chamundi Hills', 'Brindavan Gardens'],
    foods: ['Mysore Pak', 'Mysore Masala Dosa', 'Filter Coffee'],
  },
  ooty: {
    lat: 11.4102,
    lng: 76.695,
    places: ['Nilgiri Mountain Railway', 'Ooty Botanical Gardens', 'Doddabetta Peak'],
    foods: ['Homemade Nilgiri Chocolates', 'Varkey & Tea', 'Hot Avial & Rice'],
  },
  kochi: {
    lat: 9.9312,
    lng: 76.2673,
    places: ['Fort Kochi Chinese Fishing Nets', 'Mattancherry Palace', 'Marine Drive Walkway'],
    foods: ['Appam & Stew', 'Karimeen Pollichathu', 'Malabar Parotta'],
  },
  munnar: {
    lat: 10.0889,
    lng: 77.0595,
    places: ['Eravikulam National Park', 'Tea Museum & Estates', 'Top Station Viewpoint'],
    foods: ['Kerala Sadya', 'Puttu & Kadala Curry', 'Spiced Cardamom Tea'],
  },
  pondicherry: {
    lat: 11.9416,
    lng: 79.8083,
    places: ['Promenade Beach & White Town', 'Auroville Matrimandir View', 'Paradise Beach'],
    foods: ['French Croissants & Crepes', 'Pondy Fish Curry', 'Filter Coffee'],
  },
  chennai: {
    lat: 13.0827,
    lng: 80.2707,
    places: ['Marina Beach Sunrise', 'Kapaleeshwarar Temple', 'Mylapore Heritage Walk'],
    foods: ['Idli Sambar & Medu Vada', 'Filter Kaapi', 'Chettinad Curry'],
  },
  hyderabad: {
    lat: 17.385,
    lng: 78.4867,
    places: ['Charminar & Laad Bazaar', 'Golconda Fort', 'Hussain Sagar Lake'],
    foods: ['Hyderabadi Dum Biryani', 'Irani Chai & Osmania Biscuits', 'Double Ka Meetha'],
  },
  kolkata: {
    lat: 22.5726,
    lng: 88.3639,
    places: ['Victoria Memorial', 'Howrah Bridge & Prinsep Ghat', 'Park Street'],
    foods: ['Kathi Rolls', 'Rosogolla & Mishti Doi', 'Kosha Mangsho / Phuchka'],
  },
  darjeeling: {
    lat: 27.041,
    lng: 88.2663,
    places: ['Tiger Hill Sunrise', 'Darjeeling Himalayan Toy Train', 'Batasia Loop'],
    foods: ['Darjeeling First Flush Tea', 'Steamed Pork/Veg Momos', 'Thukpa'],
  },
  gangtok: {
    lat: 27.3314,
    lng: 88.6138,
    places: ['MG Marg', 'Tsomgo Lake', 'Rumtek Monastery'],
    foods: ['Phagshapa / Sha Phaley', 'Thukpa', 'Sikkimese Momos'],
  },
  patna: {
    lat: 25.5941,
    lng: 85.1376,
    places: ['Sabhyata Dwar & Ganga Path', 'Patna Sahib', 'Golghar'],
    foods: ['Litti Chokha', 'Khaja', 'Tilkut'],
  },
  varanasi: {
    lat: 25.3176,
    lng: 82.9739,
    places: ['Dashashwamedh Ghat Aarti', 'Assi Ghat Sunrise Boat', 'Sarnath'],
    foods: ['Banarasi Tamatar Chaat', 'Malaiyyo', 'Thandai'],
  },
  ahmedabad: {
    lat: 23.0225,
    lng: 72.5714,
    places: ['Sabarmati Riverfront & Ashram', 'Adalaj Stepwell', 'Old City Pol Walk'],
    foods: ['Khaman Dhokla', 'Fafda Jalebi', 'Gujarati Thali'],
  },
  indore: {
    lat: 22.7196,
    lng: 75.8577,
    places: ['Rajwada Palace', 'Sarafa Night Food Bazaar', 'Lal Bagh Palace'],
    foods: ['Indori Poha & Jalebi', 'Bhutte Ka Kees', 'Garadu Chaat'],
  },
  bhopal: {
    lat: 23.2599,
    lng: 77.4126,
    places: ['Upper Lake (Bhojtal)', 'Van Vihar', 'Taj-ul-Masajid'],
    foods: ['Bhopali Poha Jalebi', 'Sulaimani Chai', 'Bhutte Ka Kees'],
  },
  guwahati: {
    lat: 26.1445,
    lng: 91.7362,
    places: ['Kamakhya Temple', 'Brahmaputra River Cruise', 'Umananda Island'],
    foods: ['Assamese Thali', 'Pitha & Laru', 'Assam Orthodox Tea'],
  },
  shillong: {
    lat: 25.5788,
    lng: 91.8933,
    places: ['Umiam Lake', 'Ward’s Lake & Police Bazar', 'Laitlum Canyons'],
    foods: ['Jadoh', 'Dohneiiong / Tungrymbai', 'Khasi Momos'],
  },
  dubai: {
    lat: 25.2048,
    lng: 55.2708,
    places: ['Burj Khalifa & Dubai Fountain', 'Al Fahidi Historical District', 'JBR Marina Walk'],
    foods: ['Shawarma & Manakish', 'Kunafa', 'Arabic Coffee & Dates'],
  },
  singapore: {
    lat: 1.3521,
    lng: 103.8198,
    places: ['Gardens by the Bay', 'Marina Bay Sands Waterfront', 'Haji Lane & Kampong Glam'],
    foods: ['Hainanese Chicken Rice', 'Laksa', 'Kaya Toast & Kopi'],
  },
  bangkok: {
    lat: 13.7563,
    lng: 100.5018,
    places: ['Grand Palace & Wat Arun', 'Chao Phraya Boat Ride', 'Chatuchak Weekend Market'],
    foods: ['Pad Thai', 'Mango Sticky Rice', 'Tom Yum Soup'],
  },
  london: {
    lat: 51.5074,
    lng: -0.1278,
    places: ['Tower Bridge & South Bank', 'British Museum', 'Covent Garden'],
    foods: ['Fish & Chips', 'Borough Market Pastries', 'Afternoon Scones & Tea'],
  },
  paris: {
    lat: 48.8566,
    lng: 2.3522,
    places: ['Eiffel Tower & Champ de Mars', 'Louvre Museum', 'Montmartre'],
    foods: ['Butter Croissant & Pain au Chocolat', 'Crêpes', 'Macarons'],
  },
  tokyo: {
    lat: 35.6762,
    lng: 139.6503,
    places: ['Senso-ji Temple Asakusa', 'Shibuya Crossing', 'Meiji Jingu Shrine'],
    foods: ['Tonkotsu / Shoyu Ramen', 'Fresh Sushi', 'Matcha Parfait'],
  },
  'new york': {
    lat: 40.7128,
    lng: -74.006,
    places: ['Central Park', 'Brooklyn Bridge Walk', 'Times Square & High Line'],
    foods: ['NY-Style Pizza Slice', 'Bagel with Cream Cheese', 'Cheesecake'],
  },
};

export const MODE_SPEED_KMH: Record<TravelMode, number> = {
  flight: 650,
  train: 70,
  car: 55,
  bus: 45,
  bike: 40,
  walking: 4.5,
};

export function lookupCuratedCity(name: string): CityInfo | null {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return null;
  if (CURATED_CITIES[normalized]) {
    return CURATED_CITIES[normalized];
  }
  if (normalized.length < 3) return null;
  for (const [key, info] of Object.entries(CURATED_CITIES)) {
    if (normalized.includes(key) || (normalized.length >= 4 && key.includes(normalized))) {
      return info;
    }
  }
  return null;
}

const geocodeCache = new Map<string, { lat: number; lng: number } | null>();

/**
 * Resolves coordinates for any city or stop name:
 * 1. Instant lookup in `CURATED_CITIES`
 * 2. In-memory cache
 * 3. Live OpenStreetMap Nominatim geocoding fallback
 */
export async function resolveStopCoordinates(
  name: string
): Promise<{ lat: number; lng: number } | null> {
  const curated = lookupCuratedCity(name);
  if (curated) {
    return { lat: curated.lat, lng: curated.lng };
  }

  const key = name.trim().toLowerCase();
  if (!key) return null;
  if (geocodeCache.has(key)) {
    return geocodeCache.get(key) ?? null;
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(name.trim())}`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'TripSplit/1.0 (https://tripsplit.local)',
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) {
      geocodeCache.set(key, null);
      return null;
    }
    const results = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    const first = results?.[0];
    const lat = first?.lat != null ? Number(first.lat) : NaN;
    const lng = first?.lon != null ? Number(first.lon) : NaN;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const coords = { lat, lng };
      geocodeCache.set(key, coords);
      return coords;
    }
  } catch {
    // Graceful fallback if offline or rate-limited
  }

  geocodeCache.set(key, null);
  return null;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function estimateLegSummary(
  prevStop: Pick<TripStop, 'lat' | 'lng' | 'name'>,
  nextStop: Pick<TripStop, 'lat' | 'lng' | 'name' | 'travel_mode_from_prev'>
): { distanceKm: number | null; estimatedMinutes: number | null } {
  const prevCoords =
    prevStop.lat != null && prevStop.lng != null
      ? { lat: prevStop.lat, lng: prevStop.lng }
      : lookupCuratedCity(prevStop.name);
  const nextCoords =
    nextStop.lat != null && nextStop.lng != null
      ? { lat: nextStop.lat, lng: nextStop.lng }
      : lookupCuratedCity(nextStop.name);

  if (!prevCoords || !nextCoords) {
    return { distanceKm: null, estimatedMinutes: null };
  }

  const straightKm = haversineKm(
    prevCoords.lat,
    prevCoords.lng,
    nextCoords.lat,
    nextCoords.lng
  );
  const mode = nextStop.travel_mode_from_prev ?? 'car';
  // Road/rail factor (~1.22x straight line unless flight)
  const effectiveKm = mode === 'flight' ? straightKm : Math.round(straightKm * 1.22);
  const speed = MODE_SPEED_KMH[mode];
  const overheadMinutes = mode === 'flight' ? 90 : mode === 'train' ? 20 : 0;
  const minutes = Math.max(10, Math.round((effectiveKm / speed) * 60) + overheadMinutes);

  return { distanceKm: effectiveKm, estimatedMinutes: minutes };
}
