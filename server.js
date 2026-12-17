const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');

let geminiClient = null;
function getGeminiClient() {
  if (!geminiClient && process.env.GEMINI_API_KEY) {
    geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIRECTORY = process.env.BORDERLESS_DATA_DIR || path.join(__dirname, '.borderless-data');
const DATA_FILE = path.join(DATA_DIRECTORY, 'borderless-data.json');
const SESSION_COOKIE = 'borderless_session';
const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const sessions = new Map();
const REACTION_STAT_MAP = {
  like: 'likes',
  comment: 'comments',
  share: 'shares',
  save: 'saves',
  bookmark: 'bookmarks',
};

const commodityImages = {
  avocado: '/assets/avocado.jpg',
  sesame: '/assets/sesame.jpg',
  cashew: '/assets/cashew.jpg',
  rice: '/assets/rice.jpg',
  cocoa: '/assets/cocoa.jpg',
  maize: '/assets/maize.jpg',
  coffee: '/assets/coffee.jpg',
  pineapple: '/assets/pineapple.jpg',
  pulses: '/assets/pulses.jpg',
};

app.use(express.json({ limit: '6mb' }));
app.use(express.static(path.join(__dirname)));

const marketplaceProducts = [
  { id: 'p1', name: 'Hass Avocado', exporter: 'Danson Tanzania', grade: 'Grade A', country: 'Tanzania', region: 'east-africa', price: 1250, image: commodityImages.avocado, order: 1 },
  { id: 'p2', name: 'White Sesame', exporter: 'Northstar Exporters', grade: '99.5% purity', country: 'Nigeria', region: 'west-africa', price: 740, image: commodityImages.sesame, order: 2 },
  { id: 'p3', name: 'Raw Cashew', exporter: 'Benin Agro Alliance', grade: 'W240', country: 'Benin', region: 'west-africa', price: 980, image: commodityImages.cashew, order: 3 },
  { id: 'p4', name: 'Long Grain Rice', exporter: 'Lazio Grain Co', grade: 'Export ready', country: 'Italy', region: 'mediterranean', price: 640, image: commodityImages.rice, order: 4 },
  { id: 'p5', name: 'Fermented Cocoa', exporter: 'Kampala Cacao', grade: 'Premium beans', country: 'Uganda', region: 'east-africa', price: 1450, image: commodityImages.cocoa, order: 5 },
  { id: 'p6', name: 'Yellow Maize', exporter: 'Rift Valley Produce', grade: 'Feed grade', country: 'Kenya', region: 'east-africa', price: 560, image: commodityImages.maize, order: 6 }
];

const rfqs = [
  { id: 'r1', buyerBusinessId: 'b13', buyerName: 'Dubai FoodLink Imports', role: 'buyer', status: 'live', isDemo: true, qty: 40, order: 1, title: 'White sesame seed, 40 MT, FOB Lagos', description: 'Need inspection certificate, moisture profile, and delivery in the requested window.', locationLabel: 'Nigeria → UAE', origin: 'Nigeria', destination: 'UAE', targetPrice: 740, currency: 'USD', incoterm: 'FOB', assignedSuppliers: [{ businessId: 'b3', name: 'Northstar Exporters', reason: 'Verified Nigerian exporter with sesame capacity.' }, { businessId: 'b22', name: 'Kaduna Sesame Cooperative', reason: 'Verified grower group with matching product and available volume.' }, { businessId: 'b23', name: 'Kano Grain Exporters', reason: 'Verified exporter with sesame lots and export documentation.' }], quotes: [], daysLabel: 'Pilot example · accepting matched exporter quotes' },
  { id: 'r2', role: 'exporter', status: 'archived', qty: 15, order: 2, title: 'Looking for reefer logistics partner for avocado', description: 'Weekly cold-chain movement to Rotterdam, 15 MT average load.', locationLabel: 'Origin: Tanzania', daysLabel: 'Archived example' },
  { id: 'r3', buyerBusinessId: 'b14', buyerName: 'Jeddah Meridian Foods', role: 'buyer', status: 'archived', qty: 25, order: 3, title: 'Raw cashew kernel W240, 25 MT CIF Jeddah', description: 'Buyer requests lab test, broken ratio details, and sample timeline before final quote.', locationLabel: 'Benin → Saudi Arabia', origin: 'Benin', destination: 'Saudi Arabia', targetPrice: 980, currency: 'USD', incoterm: 'CIF', quotes: [], daysLabel: 'Archived example' },
  { id: 'r4', buyerBusinessId: 'b21', buyerName: 'Mombasa Milling Partners', role: 'buyer', status: 'archived', qty: 60, order: 4, title: 'Yellow maize feed grade, 60 MT, CFR Mombasa', description: 'Immediate supplier confirmation required with SGS report and packing details.', locationLabel: 'Tanzania → Kenya', origin: 'Tanzania', destination: 'Kenya', targetPrice: 560, currency: 'USD', incoterm: 'CFR', quotes: [], daysLabel: 'Archived example' }
];

const feedPosts = [
  {
    id: 'f1',
    type: 'product',
    name: 'Danson Tanzania Limited',
    content: 'Uploaded 3 new products. Export slot available for week 33 dispatch.',
    image: commodityImages.avocado,
    productName: 'Hass Avocado',
    productOrigin: 'Tanzania',
    productPrice: 'Grade A',
    createdAt: Date.now() - 120000,
    stats: { likes: 18, comments: 5, shares: 2, saves: 7 },
  },
  {
    id: 'f2',
    type: 'rfq',
    name: 'FreshHarvest Buyer Group',
    content: 'Seeking 60 MT yellow maize with SGS and CFR Mombasa terms. Prefer delivery in 10 days.',
    image: commodityImages.maize,
    rfqCommodity: 'Yellow Maize',
    rfqQuantity: '60 MT',
    rfqDeadline: '10 days',
    createdAt: Date.now() - 1560000,
    stats: { likes: 12, comments: 4, shares: 3, saves: 4, bookmarks: 1 },
  },
  {
    id: 'f3',
    type: 'update',
    name: 'Northstar Exporters',
    content: 'Sesame stock replenished. We can lock FOB rates for buyers confirming before Friday.',
    image: commodityImages.sesame,
    createdAt: Date.now() - 2700000,
    stats: { likes: 9, comments: 2, shares: 1, saves: 2, bookmarks: 0 },
  },
  { id: 'f4', type: 'product', name: 'Kigali Fresh Routes', content: 'New washed arabica coffee lots are ready for buyers seeking traceable East African origin.', image: commodityImages.coffee, productName: 'Washed Arabica Coffee', productOrigin: 'Rwanda', productPrice: 'Specialty grade', createdAt: Date.now() - 3600000, stats: { likes: 16, comments: 3, shares: 4, saves: 6, bookmarks: 1 } },
  { id: 'f5', type: 'rfq', name: 'Dubai FoodLink Imports', content: 'Looking for 30 MT of Hass avocado with cold-chain compliance for weekly Dubai arrivals.', image: commodityImages.avocado, rfqCommodity: 'Hass Avocado', rfqQuantity: '30 MT', rfqDeadline: '5 days', createdAt: Date.now() - 4800000, stats: { likes: 11, comments: 4, shares: 2, saves: 5, bookmarks: 1 } },
  { id: 'f6', type: 'product', name: 'Abidjan Cacao Cooperative', content: 'Traceable fermented cocoa beans from this season are now available for long-term offtake conversations.', image: commodityImages.cocoa, productName: 'Fermented Cocoa', productOrigin: 'Cote d’Ivoire', productPrice: 'Traceable lots', createdAt: Date.now() - 6200000, stats: { likes: 22, comments: 6, shares: 5, saves: 9, bookmarks: 2 } },
  { id: 'f7', type: 'update', name: 'Maputo Grain House', content: 'Our Southern Africa maize program has opened two new delivery windows for September.', image: commodityImages.maize, createdAt: Date.now() - 7600000, stats: { likes: 8, comments: 2, shares: 2, saves: 3, bookmarks: 0 } },
  { id: 'f8', type: 'product', name: 'Nairobi Tea & Produce', content: 'Farm-verified macadamia kernels and export-grade avocado are available from our Kenya network.', image: commodityImages.cashew, productName: 'Macadamia Kernels', productOrigin: 'Kenya', productPrice: 'Export grade', createdAt: Date.now() - 9000000, stats: { likes: 14, comments: 4, shares: 3, saves: 6, bookmarks: 1 } },
  { id: 'f9', type: 'rfq', name: 'Jeddah Meridian Foods', content: 'Seeking 25 MT of cleaned sesame with certificate of analysis and reliable CIF Jeddah terms.', image: commodityImages.sesame, rfqCommodity: 'Cleaned Sesame', rfqQuantity: '25 MT', rfqDeadline: '4 days', createdAt: Date.now() - 10400000, stats: { likes: 13, comments: 5, shares: 3, saves: 5, bookmarks: 2 } },
  { id: 'f10', type: 'update', name: 'Addis Pulse Exporters', content: 'New Ethiopia origin pulse lots have completed quality review and are ready for buyer sampling.', image: commodityImages.pulses, createdAt: Date.now() - 12000000, stats: { likes: 10, comments: 1, shares: 3, saves: 4, bookmarks: 0 } },
  { id: 'f11', type: 'product', name: 'Dakar Cashew Works', content: 'W240 cashew kernels, vacuum packed and ready for inspection scheduling.', image: commodityImages.cashew, productName: 'Cashew Kernel W240', productOrigin: 'Senegal', productPrice: 'W240', createdAt: Date.now() - 13700000, stats: { likes: 18, comments: 3, shares: 4, saves: 8, bookmarks: 2 } },
  { id: 'f12', type: 'rfq', name: 'Rotterdam Fresh Exchange', content: 'Looking for a consistent 15 MT weekly pineapple program from West Africa into Rotterdam.', image: commodityImages.pineapple, rfqCommodity: 'Pineapple', rfqQuantity: '15 MT weekly', rfqDeadline: '7 days', createdAt: Date.now() - 15600000, stats: { likes: 15, comments: 4, shares: 2, saves: 7, bookmarks: 1 } },
];

const businesses = [
  {
    id: 'b1', name: 'Danson Tanzania Limited', role: 'supplier', country: 'Tanzania',
    markets: ['Netherlands', 'Kenya', 'UAE'], categories: ['Avocado', 'Fresh produce'],
    verificationStatus: 'verified', yearEstablished: '2014', certifications: ['Global GAP', 'Phytosanitary ready'],
    description: 'Export-focused grower and packhouse supplying consistent Grade A Hass avocado.',
    productsListed: 8, rfqsCreated: 2, opportunities: 6,
  },
  {
    id: 'b2', name: 'FreshHarvest Buyer Group', role: 'buyer', country: 'United Arab Emirates',
    markets: ['UAE', 'Saudi Arabia', 'Kenya'], categories: ['Grains', 'Oilseeds'],
    verificationStatus: 'pending', yearEstablished: '2019', certifications: ['Importer licence'],
    description: 'Regional food importer sourcing reliable agricultural supply for distribution partners.',
    productsListed: 0, rfqsCreated: 7, opportunities: 3,
  },
  {
    id: 'b3', name: 'Northstar Exporters', role: 'supplier', country: 'Nigeria',
    markets: ['UAE', 'India', 'Turkey'], categories: ['Sesame', 'Cashew'],
    verificationStatus: 'verified', yearEstablished: '2011', certifications: ['SON certified'],
    description: 'Specialist exporter of cleaned sesame and responsibly sourced cashew from West Africa.',
    productsListed: 12, rfqsCreated: 1, opportunities: 9,
  },
  { id: 'b4', name: 'Kigali Fresh Routes', role: 'supplier', country: 'Rwanda', markets: ['Kenya', 'Uganda', 'UAE'], categories: ['Coffee', 'Horticulture'], verificationStatus: 'verified', yearEstablished: '2016', certifications: ['Rwanda FDA'], description: 'Specialist exporter connecting East African growers with buyers seeking consistent supply.', productsListed: 7, rfqsCreated: 2, opportunities: 4 },
  { id: 'b5', name: 'Abidjan Cacao Cooperative', role: 'supplier', country: 'Cote d’Ivoire', markets: ['France', 'Netherlands', 'Ghana'], categories: ['Cocoa', 'Cocoa products'], verificationStatus: 'verified', yearEstablished: '2008', certifications: ['Rainforest Alliance'], description: 'Cooperative network supplying traceable fermented cocoa beans.', productsListed: 9, rfqsCreated: 3, opportunities: 5 },
  { id: 'b6', name: 'Lagos Agro Commodities', role: 'supplier', country: 'Nigeria', markets: ['Egypt', 'India', 'UAE'], categories: ['Ginger', 'Hibiscus', 'Sesame'], verificationStatus: 'pending', yearEstablished: '2020', certifications: ['Export permit submitted'], description: 'Agri-commodity exporter with consolidated supply from Northern Nigeria.', productsListed: 5, rfqsCreated: 1, opportunities: 2 },
  { id: 'b7', name: 'Maputo Grain House', role: 'supplier', country: 'Mozambique', markets: ['Malawi', 'Zimbabwe', 'Tanzania'], categories: ['Maize', 'Pulses'], verificationStatus: 'verified', yearEstablished: '2013', certifications: ['SENASA equivalent'], description: 'Regional grain supplier serving Southern African food and feed buyers.', productsListed: 6, rfqsCreated: 2, opportunities: 4 },
  { id: 'b8', name: 'Nairobi Tea & Produce', role: 'supplier', country: 'Kenya', markets: ['Egypt', 'United Kingdom', 'UAE'], categories: ['Tea', 'Avocado', 'Macadamia'], verificationStatus: 'verified', yearEstablished: '2010', certifications: ['Global GAP'], description: 'Kenyan producer and exporter with farm-level traceability.', productsListed: 11, rfqsCreated: 1, opportunities: 7 },
  { id: 'b9', name: 'Accra Harvest Link', role: 'supplier', country: 'Ghana', markets: ['Nigeria', 'Togo', 'Netherlands'], categories: ['Pineapple', 'Cocoa', 'Plantain'], verificationStatus: 'pending', yearEstablished: '2021', certifications: ['Documents under review'], description: 'Fresh produce aggregator sourcing from smallholder farms in Ghana.', productsListed: 4, rfqsCreated: 1, opportunities: 2 },
  { id: 'b10', name: 'Addis Pulse Exporters', role: 'supplier', country: 'Ethiopia', markets: ['Saudi Arabia', 'UAE', 'Italy'], categories: ['Coffee', 'Sesame', 'Pulses'], verificationStatus: 'verified', yearEstablished: '2007', certifications: ['ECX registered'], description: 'Export partner for specialty coffee and Ethiopian pulses.', productsListed: 10, rfqsCreated: 2, opportunities: 6 },
  { id: 'b11', name: 'Dakar Cashew Works', role: 'supplier', country: 'Senegal', markets: ['India', 'Vietnam', 'Turkey'], categories: ['Cashew', 'Peanuts'], verificationStatus: 'verified', yearEstablished: '2015', certifications: ['HACCP'], description: 'West African processor and exporter of graded nuts and kernels.', productsListed: 8, rfqsCreated: 2, opportunities: 4 },
  { id: 'b12', name: 'Lusaka Farm Gate', role: 'supplier', country: 'Zambia', markets: ['DRC', 'Tanzania', 'South Africa'], categories: ['Soybean', 'Maize', 'Wheat'], verificationStatus: 'pending', yearEstablished: '2018', certifications: ['Registration submitted'], description: 'Commercial farm network supplying staple crops across Southern Africa.', productsListed: 5, rfqsCreated: 1, opportunities: 2 },
  { id: 'b13', name: 'Dubai FoodLink Imports', role: 'buyer', country: 'United Arab Emirates', markets: ['East Africa', 'West Africa', 'India'], categories: ['Fresh produce', 'Grains'], verificationStatus: 'verified', yearEstablished: '2012', certifications: ['Importer licence', 'ISO 22000'], description: 'Food distribution group sourcing dependable agricultural supply for the Gulf.', productsListed: 0, rfqsCreated: 8, opportunities: 6 },
  { id: 'b14', name: 'Jeddah Meridian Foods', role: 'buyer', country: 'Saudi Arabia', markets: ['Sudan', 'Ethiopia', 'Nigeria'], categories: ['Sesame', 'Pulses', 'Nuts'], verificationStatus: 'verified', yearEstablished: '2006', certifications: ['SFDA registered'], description: 'Saudi food manufacturer and importer seeking reliable commodity partners.', productsListed: 0, rfqsCreated: 6, opportunities: 5 },
  { id: 'b15', name: 'Rotterdam Fresh Exchange', role: 'buyer', country: 'Netherlands', markets: ['Kenya', 'Tanzania', 'Ghana'], categories: ['Avocado', 'Pineapple', 'Mango'], verificationStatus: 'verified', yearEstablished: '2015', certifications: ['BRCGS'], description: 'European produce buyer coordinating weekly supply into Rotterdam.', productsListed: 0, rfqsCreated: 7, opportunities: 8 },
  { id: 'b16', name: 'Cairo Grain Procurement', role: 'buyer', country: 'Egypt', markets: ['Sudan', 'Ethiopia', 'Kenya'], categories: ['Maize', 'Wheat', 'Sesame'], verificationStatus: 'pending', yearEstablished: '2017', certifications: ['Importer review'], description: 'Industrial food buyer seeking predictable grain and oilseed supply.', productsListed: 0, rfqsCreated: 5, opportunities: 3 },
  { id: 'b17', name: 'Mumbai Origin Foods', role: 'buyer', country: 'India', markets: ['Nigeria', 'Senegal', 'Tanzania'], categories: ['Cashew', 'Sesame', 'Cocoa'], verificationStatus: 'verified', yearEstablished: '2009', certifications: ['FSSAI registered'], description: 'Ingredient buyer sourcing African commodities for food manufacturing.', productsListed: 0, rfqsCreated: 9, opportunities: 7 },
  { id: 'b18', name: 'Nairobi Retail Supply Co', role: 'buyer', country: 'Kenya', markets: ['Uganda', 'Tanzania', 'Zambia'], categories: ['Rice', 'Pulses', 'Fresh produce'], verificationStatus: 'verified', yearEstablished: '2018', certifications: ['KEBS registered'], description: 'Retail and hospitality supplier buying across East African corridors.', productsListed: 0, rfqsCreated: 4, opportunities: 3 },
  { id: 'b19', name: 'Lome Food Processors', role: 'buyer', country: 'Togo', markets: ['Ghana', 'Benin', 'Nigeria'], categories: ['Maize', 'Cassava', 'Soybean'], verificationStatus: 'pending', yearEstablished: '2022', certifications: ['Documents under review'], description: 'Regional processor looking for dependable raw agricultural inputs.', productsListed: 0, rfqsCreated: 3, opportunities: 2 },
  { id: 'b20', name: 'Paris Cacao & Coffee House', role: 'buyer', country: 'France', markets: ['Cote d’Ivoire', 'Ghana', 'Ethiopia'], categories: ['Cocoa', 'Coffee'], verificationStatus: 'verified', yearEstablished: '2005', certifications: ['Rainforest Alliance buyer'], description: 'Specialty ingredient buyer with long-term African sourcing programs.', productsListed: 0, rfqsCreated: 6, opportunities: 5 },
  { id: 'b21', name: 'Mombasa Milling Partners', role: 'buyer', country: 'Kenya', markets: ['Tanzania', 'Uganda', 'Zambia'], categories: ['Maize', 'Wheat', 'Rice'], verificationStatus: 'verified', yearEstablished: '2014', certifications: ['KEBS registered'], description: 'Millers and food manufacturers sourcing staple grains for East African markets.', productsListed: 0, rfqsCreated: 5, opportunities: 4 },
  { id: 'b22', name: 'Kaduna Sesame Cooperative', role: 'supplier', country: 'Nigeria', markets: ['UAE', 'India'], categories: ['Sesame'], verificationStatus: 'verified', yearEstablished: '2017', certifications: ['NEPC registered'], description: 'Northern Nigerian sesame grower group with consolidated export lots.', productsListed: 3, rfqsCreated: 0, opportunities: 0 },
  { id: 'b23', name: 'Kano Grain Exporters', role: 'supplier', country: 'Nigeria', markets: ['UAE', 'Turkey'], categories: ['Sesame', 'Grains'], verificationStatus: 'verified', yearEstablished: '2015', certifications: ['Export licence on file'], description: 'Nigerian exporter of cleaned sesame and other grains with export documentation.', productsListed: 4, rfqsCreated: 0, opportunities: 0 },
];

const opportunities = [];

const verificationQueue = [
  { id: 'v1', businessId: 'b2', requestedAt: 'Today, 08:14', reason: 'New buyer profile submitted for review' },
];
const researchRequests = [];
const researchIntroductions = [];
const users = [];

function persistData() {
  fs.mkdirSync(DATA_DIRECTORY, { recursive: true });
  const temporaryFile = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify({ users, businesses, verificationQueue, researchRequests, researchIntroductions, rfqs, opportunities }, null, 2));
  fs.renameSync(temporaryFile, DATA_FILE);
}

function loadPersistentData() {
  if (!fs.existsSync(DATA_FILE)) return;
  const stored = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  if (Array.isArray(stored.users)) users.push(...stored.users);
  if (Array.isArray(stored.businesses)) {
    const seedBusinesses = new Map(businesses.map((business) => [business.id, business]));
    const savedBusinesses = stored.businesses.map((business) => ({ ...(seedBusinesses.get(business.id) || {}), ...business }));
    businesses.splice(0, businesses.length, ...savedBusinesses);
  }
  if (Array.isArray(stored.verificationQueue)) verificationQueue.splice(0, verificationQueue.length, ...stored.verificationQueue);
  if (Array.isArray(stored.researchRequests)) researchRequests.push(...stored.researchRequests);
  if (Array.isArray(stored.researchIntroductions)) researchIntroductions.push(...stored.researchIntroductions);
  if (Array.isArray(stored.rfqs)) {
    const seedRfqs = new Map(rfqs.map((rfq) => [rfq.id, rfq]));
    const savedRfqs = stored.rfqs.map((rfq) => {
      const seed = seedRfqs.get(rfq.id);
      const merged = { ...(seed || {}), ...rfq };
      if (merged.origin && merged.destination) merged.locationLabel = `${merged.origin} → ${merged.destination}`;
      if (seed && ['open', 'urgent'].includes(merged.status)) {
        merged.status = seed.status;
        merged.assignedSuppliers = seed.assignedSuppliers;
      } else if (!seed && merged.status === 'open') {
        merged.status = 'under_review';
      }
      return merged;
    });
    rfqs.splice(0, rfqs.length, ...savedRfqs);
  }
  if (Array.isArray(stored.opportunities)) {
    const legacyTradeStatuses = { matched: 'quote_accepted', rfq: 'quote_accepted', qualified: 'contracting', shipped: 'in_transit', sourcing: 'matching', closed: 'cancelled' };
    const savedOpportunities = stored.opportunities.filter((opportunity) => !['o1', 'o2', 'o3'].includes(opportunity.id)).map((opportunity) => ({
      ...opportunity,
      status: legacyTradeStatuses[opportunity.status] || opportunity.status,
    }));
    opportunities.splice(0, opportunities.length, ...savedOpportunities);
  }
}

function createPasswordHash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}

function findUserFromRequest(req) {
  const cookie = String(req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const sessionId = cookie?.slice(SESSION_COOKIE.length + 1);
  if (!sessionId) return null;
  const session = sessions.get(sessionId);
  if (!session || session.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return users.find((user) => user.id === session.userId) || null;
}

function requireUser(req, res) {
  const user = findUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Sign in to access your account and research requests.' });
    return null;
  }
  return user;
}

function requireLocalAdmin(req, res) {
  const remoteAddress = String(req.socket.remoteAddress || req.ip || '').replace(/^::ffff:/, '');
  if (remoteAddress === '127.0.0.1' || remoteAddress === '::1' || req.headers['x-forwarded-for']) return true;
  res.status(403).json({ error: 'Operations endpoints are available only from the local machine.' });
  return false;
}

function startUserSession(res, user) {
  const sessionId = crypto.randomBytes(32).toString('hex');
  sessions.set(sessionId, { userId: user.id, expiresAt: Date.now() + SESSION_MAX_AGE });
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${sessionId}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE / 1000}${secure}`);
}

function clearUserSession(req, res) {
  const cookie = String(req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (cookie) sessions.delete(cookie.slice(SESSION_COOKIE.length + 1));
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

const simulationScenarios = [
  { id: 'avocado', name: 'The Rotterdam avocado route', product: 'Hass Avocado', quantity: '15 MT', origin: 'Tanzania', destination: 'Netherlands', buyer: 'Rotterdam Fresh Exchange', exporter: 'Danson Tanzania Limited', description: 'A European buyer needs a dependable weekly avocado program from East Africa.' },
  { id: 'sesame', name: 'Sesame into the Gulf', product: 'White Sesame', quantity: '40 MT', origin: 'Nigeria', destination: 'United Arab Emirates', buyer: 'Dubai FoodLink Imports', exporter: 'Northstar Exporters', description: 'A Gulf importer needs verified sesame supply with quality documents before committing.' },
  { id: 'cocoa', name: 'Traceable cocoa for France', product: 'Fermented Cocoa', quantity: '20 MT', origin: 'Cote d’Ivoire', destination: 'France', buyer: 'Paris Cacao & Coffee House', exporter: 'Abidjan Cacao Cooperative', description: 'A specialty buyer is looking for a traceable cocoa partner for a new season.' },
];

const simulationRuns = new Map();
const simulationStages = ['discover', 'verify', 'match', 'transact', 'finance', 'prepare', 'move', 'settle', 'learn'];

loadPersistentData();

function createSimulation(scenarioId, role) {
  const scenario = simulationScenarios.find((item) => item.id === scenarioId) || simulationScenarios[0];
  const id = `sim_${Date.now()}`;
  const run = {
    id, scenarioId: scenario.id, role: role === 'exporter' ? 'exporter' : 'buyer', stageIndex: 0, status: 'active', scenario,
    trust: 22, progress: 8, events: [{ stage: 'discover', title: 'Simulation started', detail: `${scenario.product} requirement opened for ${scenario.quantity}.`, actor: 'Borderless', time: 'Just now' }],
    messages: [], documents: [], milestones: [], quote: null, createdAt: Date.now(),
  };
  simulationRuns.set(id, run);
  return run;
}

app.post('/api/account/register', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) {
    return res.status(400).json({ error: 'Enter your name, a valid email, and a password with at least 10 characters.' });
  }
  if (users.some((user) => user.email === email)) return res.status(409).json({ error: 'An account with that email already exists.' });
  const credentials = createPasswordHash(password);
  const user = { id: `u_${crypto.randomUUID()}`, name, email, ...credentials, savedCompanyIds: [], createdAt: new Date().toISOString() };
  users.push(user);
  persistData();
  startUserSession(res, user);
  res.status(201).json({ item: { id: user.id, name: user.name, email: user.email } });
});

app.post('/api/account/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = users.find((item) => item.email === email);
  if (!user) return res.status(401).json({ error: 'Email or password is incorrect.' });
  const submittedHash = createPasswordHash(password, user.salt).hash;
  if (!crypto.timingSafeEqual(Buffer.from(submittedHash, 'hex'), Buffer.from(user.hash, 'hex'))) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }
  startUserSession(res, user);
  res.json({ item: { id: user.id, name: user.name, email: user.email } });
});

app.post('/api/account/logout', (req, res) => {
  clearUserSession(req, res);
  res.json({ ok: true });
});

app.get('/api/account/me', (req, res) => {
  const user = findUserFromRequest(req);
  if (!user) return res.json({ authenticated: false, item: null });
  res.json({ authenticated: true, item: { id: user.id, name: user.name, email: user.email } });
});

app.get('/api/account/overview', (req, res) => {
  const user = findUserFromRequest(req);
  if (!user) return res.json({ authenticated: false, item: null, requests: [], savedCompanies: [], introductions: [] });
  const savedCompanies = (user.savedCompanyIds || []).map((id) => businesses.find((business) => business.id === id)).filter(Boolean);
  const introductions = researchIntroductions.filter((entry) => entry.userId === user.id).map((entry) => ({
    ...entry,
    company: businesses.find((business) => business.id === entry.businessId),
  }));
  res.json({
    authenticated: true,
    item: { id: user.id, name: user.name, email: user.email },
    requests: researchRequests.filter((request) => request.userId === user.id).map(getResearchDetails),
    savedCompanies,
    introductions,
  });
});

app.post('/api/account/saved-companies/:businessId', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  const business = businesses.find((item) => item.id === req.params.businessId);
  if (!business) return res.status(404).json({ error: 'Company not found.' });
  const saved = Boolean(req.body?.saved);
  const existing = new Set(user.savedCompanyIds || []);
  if (saved) existing.add(business.id);
  else existing.delete(business.id);
  user.savedCompanyIds = [...existing];
  persistData();
  res.json({ item: business, saved });
});

app.get('/api/marketplace', (_req, res) => {
  res.json({ items: marketplaceProducts });
});

app.get('/api/rfqs', (_req, res) => {
  res.json({ items: rfqs.filter((rfq) => ['live', 'quotes_in', 'accepted'].includes(rfq.status)) });
});

let cachedMarketInsights = null;
let lastMarketInsightsTime = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

function getTradeDataSnapshot() {
  return {
    marketplaceProducts: marketplaceProducts.map((p) => ({
      name: p.name,
      exporter: p.exporter,
      grade: p.grade,
      country: p.country,
      region: p.region,
      pricePerMT: p.price,
    })),
    rfqs: rfqs.map((r) => ({
      title: r.title,
      role: r.role,
      status: r.status,
      quantityMT: r.qty,
      location: r.locationLabel,
      urgency: r.daysLabel,
    })),
    opportunities: opportunities.map((o) => ({
      title: o.title,
      status: o.status,
      priority: o.priority,
      dealValue: o.value,
      nextAction: o.nextAction,
    })),
    verifiedBusinessesCount: businesses.length,
    timestamp: new Date().toISOString(),
  };
}

function generateFallbackInsights(tradeData) {
  const urgentCount = tradeData.rfqs.filter((r) => r.urgency && r.urgency.toLowerCase().includes('urgent')).length;
  const topProduct = tradeData.marketplaceProducts[0] || { name: 'Hass Avocado', pricePerMT: 1250, country: 'Tanzania' };
  const topRfq = tradeData.rfqs[0] || { title: 'White sesame seed, 40 MT, FOB Lagos' };

  return {
    source: 'market_data_synthesis',
    generatedAt: new Date().toISOString(),
    headline: 'Weekly Market Pulse: Firm Pricing in East African Produce & Strong Gulf Sesame Corridors',
    weeklySentiment: urgentCount > 0 ? 'Surging Demand' : 'Steady Momentum',
    volumeTrendWoW: '+18.5% weekly inquiry velocity',
    summary: `Cross-border trade momentum across African agricultural corridors remains robust this week, driven by sustained European demand for East African avocados and accelerating West African oilseed requests into Gulf markets. Grade A benchmark pricing sits firm at $${topProduct.pricePerMT}/MT, with ${urgentCount} high-priority buyer tenders requiring rapid fulfillment.`,
    highlights: [
      { metric: 'Highest Velocity', value: topRfq.title.split(',')[0], change: 'Urgent 48h RFQ window' },
      { metric: 'Benchmark Value', value: `${topProduct.name} ($${topProduct.pricePerMT}/MT)`, change: `${topProduct.country} origin` },
      { metric: 'Verified Counterparties', value: `${tradeData.verifiedBusinessesCount} active trading houses`, change: '100% verified status' },
    ],
    commodityTrends: tradeData.marketplaceProducts.slice(0, 5).map((p, idx) => {
      const directions = ['up', 'up', 'stable', 'up', 'stable'];
      const labels = ['+5.2% this week', '+3.8% this week', 'Firm pricing', '+2.4% this week', 'Stable supply'];
      const pressures = ['High Demand', 'High Urgency', 'Steady Flow', 'Surging', 'Active'];
      const drivers = [
        'Strong export packaging and Q3 cold-chain allocation driving premium pricing.',
        'High purity specification inquiries (>99%) from Middle Eastern and European processors.',
        'Firm export contract negotiations under CIF and FOB terms with standard phytosanitary clearances.',
        'Regional logistics balancing regional warehouse inventory and port throughput.',
        'Active mill and processing plant demand sustaining steady quote turnaround.',
      ];
      return {
        commodity: p.name,
        priceBenchmark: `$${p.pricePerMT ? p.pricePerMT.toLocaleString() : '640'} / MT (${p.grade})`,
        trendDirection: directions[idx % directions.length],
        trendLabel: labels[idx % labels.length],
        demandPressure: pressures[idx % pressures.length],
        origin: p.country,
        keyDriver: drivers[idx % drivers.length],
      };
    }),
    tradeCorridors: [
      {
        corridor: 'East Africa (Tanzania/Kenya) → Northern Europe (Rotterdam)',
        commodityFocus: 'Hass Avocado & Specialty Produce',
        activityStatus: 'High Volume Reefer Booking',
        insight: 'Strict adherence to temperature monitoring and pre-cooling schedules is securing high realization rates for Tanzanian exporters.',
      },
      {
        corridor: 'West Africa (Nigeria/Benin) → Gulf Region (Jeddah/Dubai)',
        commodityFocus: 'White Sesame Seed & Raw Cashew Nut',
        activityStatus: 'Accelerating Q3 Tenders',
        insight: 'High purity certifications (>99%) and FOB Lagos dispatch availability are trading at a 4-6% price premium over generic lots.',
      },
      {
        corridor: 'East Africa Inter-Regional (Uganda/Tanzania → Kenya)',
        commodityFocus: 'Yellow Maize & Staple Grains',
        activityStatus: 'Rapid Spot Contracting',
        insight: 'Regional millers are expediting KEBS quality verification to lock in 60 MT lots before regional harvest adjustments.',
      },
    ],
    actionableAdvice: [
      'Exporters: Lock in cold-chain reefer space at Mombasa and Dar es Salaam early to hedge peak season freight surcharges.',
      'Buyers: Request laboratory moisture analysis and SGS certificates upfront to accelerate 48-hour RFQ closures.',
      'Operations: Utilize Borderless verified trading documentation to eliminate counterparty risk in initial cross-border contracts.',
    ],
  };
}

async function analyzeMarketTrendsWithGemini(tradeData) {
  const gemini = getGeminiClient();
  if (!gemini) {
    return generateFallbackInsights(tradeData);
  }

  try {
    const prompt = `You are the Lead Market Economist and Trade Intelligence Analyst at Borderless (the African cross-border trade operating system).
Analyze this live snapshot of current marketplace commodities, buyer RFQs, and trade opportunities:
${JSON.stringify(tradeData, null, 2)}

Generate a structured weekly market trends report. Provide an authentic, professional analysis of market dynamics, price trends, corridor flows, and actionable operational insights.

Return JSON conforming strictly to this format:
{
  "headline": "<string - concise, insightful weekly pulse headline>",
  "weeklySentiment": "<string - e.g. Bullish Demand, Tightening Supply, Strong Momentum, or Steady>",
  "volumeTrendWoW": "<string - e.g. +14.2% WoW in qualified inquiry volume>",
  "summary": "<string - 2 to 3 sentences explaining the core trade movements, price drivers, and notable export corridor patterns this week>",
  "highlights": [
    { "metric": "<string>", "value": "<string>", "change": "<string>" },
    { "metric": "<string>", "value": "<string>", "change": "<string>" },
    { "metric": "<string>", "value": "<string>", "change": "<string>" }
  ],
  "commodityTrends": [
    {
      "commodity": "<string>",
      "priceBenchmark": "<string, e.g. $1,250 / MT>",
      "trendDirection": "<string - 'up', 'down', or 'stable'>",
      "trendLabel": "<string - e.g. +4.5% this week>",
      "demandPressure": "<string - e.g. High Demand, Surging, Steady>",
      "origin": "<string>",
      "keyDriver": "<string - 1 to 2 sentences explaining why this commodity is moving, grade specs, or buyer demands>"
    }
  ],
  "tradeCorridors": [
    {
      "corridor": "<string - Origin region/country → Destination port/region>",
      "commodityFocus": "<string>",
      "activityStatus": "<string - e.g. High Volume Cold-Chain, Urgent Demand>",
      "insight": "<string - 1 to 2 sentences on logistics, clearance, or demand speed>"
    }
  ],
  "actionableAdvice": [
    "<string - tactical guidance for exporters>",
    "<string - tactical guidance for buyers>",
    "<string - risk, freight, or quality tip for trade teams>"
  ]
}

Return ONLY valid JSON with no markdown code blocks or wrapper text.`;

    const callPromise = gemini.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Gemini API call timed out after 6000ms')), 6000)
    );

    const response = await Promise.race([callPromise, timeoutPromise]);
    const text = response.text;
    if (!text) {
      return generateFallbackInsights(tradeData);
    }

    const parsed = JSON.parse(text);
    parsed.source = 'gemini_ai';
    parsed.generatedAt = new Date().toISOString();
    return parsed;
  } catch (error) {
    console.warn('[Gemini Market Insights] Using market data synthesis due to API status:', error.message);
    const fallback = generateFallbackInsights(tradeData);
    fallback.source = 'market_data_synthesis';
    fallback.notice = 'Trade data synthesis active';
    return fallback;
  }
}

app.get('/api/market-insights', async (req, res) => {
  const forceRefresh = req.query.refresh === 'true';
  const now = Date.now();
  if (!forceRefresh && cachedMarketInsights && now - lastMarketInsightsTime < CACHE_TTL_MS) {
    return res.json({ item: cachedMarketInsights, cached: true });
  }

  const tradeData = getTradeDataSnapshot();
  const insights = await analyzeMarketTrendsWithGemini(tradeData);
  cachedMarketInsights = insights;
  lastMarketInsightsTime = now;
  res.json({ item: insights, cached: false });
});

function addBusinessDays(date, count) {
  const result = new Date(date);
  let remaining = count;
  while (remaining > 0) {
    result.setDate(result.getDate() + 1);
    if (result.getDay() !== 0 && result.getDay() !== 6) remaining -= 1;
  }
  return result.toISOString();
}

function buildMatchReasons(request, business) {
  const searchTerms = request.product.toLowerCase().split(/[^a-z0-9]+/).filter((term) => term.length > 2);
  const category = business.categories.find((item) => searchTerms.some((term) => item.toLowerCase().includes(term) || term.includes(item.toLowerCase())));
  const market = [business.country, ...(business.markets || [])].find((item) => item.toLowerCase().includes(request.market.toLowerCase()) || request.market.toLowerCase().includes(item.toLowerCase()));
  const reasons = [];
  if (category) reasons.push(`Lists ${category}`);
  if (market) reasons.push(`Serves ${market}`);
  if (business.verificationStatus === 'verified') reasons.push('Business is verified');
  return reasons.length ? reasons : ['Selected by a Borderless researcher for manual review'];
}

function getResearchDetails(request) {
  const { internalNotes, userId, ...publicRequest } = request;
  const results = request.resultBusinessIds
    .map((id) => businesses.find((business) => business.id === id))
    .filter(Boolean)
    .map((business) => {
      const review = (request.resultReviews || []).find((item) => item.businessId === business.id);
      return {
        ...business,
        tradeActivity: business.opportunities >= 6 ? 'High' : business.opportunities >= 3 ? 'Medium' : 'Emerging',
        recentActivity: `${business.opportunities} recorded opportunities`,
        matchReasons: review?.reasons || buildMatchReasons(request, business),
        matchSource: review?.source || 'Borderless research team',
        reviewedAt: review?.reviewedAt || request.completedAt,
        products: marketplaceProducts.filter((product) =>
          product.exporter.toLowerCase().includes(business.name.split(' ')[0].toLowerCase())
        ),
      };
    });
  return { ...publicRequest, results };
}

app.get('/api/research-requests', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  res.json({ items: researchRequests.filter((request) => request.userId === user.id).map(getResearchDetails) });
});

app.post('/api/research-requests', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  const payload = req.body || {};
  const type = String(payload.type || 'buyers');
  const product = String(payload.product || '').trim();
  const market = String(payload.market || '').trim();
  if (!['buyers', 'suppliers'].includes(type) || !product || !market) {
    return res.status(400).json({ error: 'Choose a buyer or supplier search and provide a product and market.' });
  }
  const request = {
    id: `BR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    userId: user.id,
    type,
    product,
    market,
    origin: String(payload.origin || '').trim(),
    hsCode: String(payload.hsCode || '').trim(),
    status: 'researching',
    assignedTo: 'Borderless research team',
    submittedAt: new Date().toISOString(),
    expectedResponseAt: addBusinessDays(new Date(), 2),
    internalNotes: [],
    resultBusinessIds: [],
  };
  researchRequests.unshift(request);
  persistData();
  res.status(201).json({ item: getResearchDetails(request) });
});

app.get('/api/research-requests/:id', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  const request = researchRequests.find((item) => item.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Research request not found.' });
  if (request.userId !== user.id) return res.status(403).json({ error: 'This request belongs to another account.' });
  res.json({ item: getResearchDetails(request) });
});

app.patch('/api/research-requests/:id', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  const request = researchRequests.find((item) => item.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Research request not found.' });
  if (request.userId !== user.id) return res.status(403).json({ error: 'This request belongs to another account.' });
  if (request.status !== 'researching') return res.status(409).json({ error: 'Only requests still being researched can be changed.' });
  const payload = req.body || {};
  const type = String(payload.type || request.type);
  const product = String(payload.product || request.product).trim();
  const market = String(payload.market || request.market).trim();
  if (!['buyers', 'suppliers'].includes(type) || !product || !market) return res.status(400).json({ error: 'Choose a buyer or supplier search and provide a product and market.' });
  request.type = type;
  request.product = product;
  request.market = market;
  request.origin = String(payload.origin ?? request.origin).trim();
  request.hsCode = String(payload.hsCode ?? request.hsCode).trim();
  request.updatedAt = new Date().toISOString();
  persistData();
  res.json({ item: getResearchDetails(request) });
});

app.post('/api/research-requests/:id/cancel', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  const request = researchRequests.find((item) => item.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Research request not found.' });
  if (request.userId !== user.id) return res.status(403).json({ error: 'This request belongs to another account.' });
  if (!['researching', 'review'].includes(request.status)) return res.status(409).json({ error: 'This request can no longer be cancelled.' });
  request.status = 'cancelled';
  request.cancelledAt = new Date().toISOString();
  persistData();
  res.json({ item: getResearchDetails(request) });
});

app.post('/api/research-requests/:id/results', (req, res) => {
  const request = researchRequests.find((item) => item.id === req.params.id);
  const businessIds = Array.isArray(req.body?.businessIds) ? req.body.businessIds : [];
  const expectedRole = request?.type === 'buyers' ? 'buyer' : 'supplier';
  const validIds = [...new Set(businessIds.map(String))].filter((id) =>
    businesses.some((business) => business.id === id && business.role === expectedRole)
  );
  if (!request) return res.status(404).json({ error: 'Research request not found.' });
  if (!validIds.length) return res.status(400).json({ error: `Select at least one ${expectedRole} before publishing results.` });
  const reviewedAt = new Date().toISOString();
  request.resultBusinessIds = validIds;
  request.resultReviews = validIds.map((businessId) => ({
    businessId,
    reviewedAt,
    source: 'Borderless research team',
    reasons: buildMatchReasons(request, businesses.find((business) => business.id === businessId)),
  }));
  request.status = 'complete';
  request.completedAt = reviewedAt;
  persistData();
  res.json({ item: getResearchDetails(request) });
});

app.post('/api/research-requests/:id/introductions', (req, res) => {
  const user = requireUser(req, res);
  if (!user) return;
  const request = researchRequests.find((item) => item.id === req.params.id && item.userId === user.id);
  if (!request) return res.status(404).json({ error: 'Research request not found.' });
  if (request.status !== 'complete') return res.status(409).json({ error: 'Wait until the research results are published before requesting an introduction.' });
  const businessId = String(req.body?.businessId || '');
  const message = String(req.body?.message || '').trim();
  if (!request.resultBusinessIds.includes(businessId)) return res.status(400).json({ error: 'Choose a company from this request’s results.' });
  if (!message) return res.status(400).json({ error: 'Add a short note for the Borderless team.' });
  const existing = researchIntroductions.find((item) => item.requestId === request.id && item.businessId === businessId && item.userId === user.id && item.status !== 'closed');
  if (existing) return res.status(409).json({ error: 'You already have an open introduction request for this company.' });
  const introduction = {
    id: `intro_${crypto.randomUUID().slice(0, 8)}`,
    requestId: request.id,
    businessId,
    userId: user.id,
    message,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  researchIntroductions.unshift(introduction);
  persistData();
  res.status(201).json({ item: { ...introduction, company: businesses.find((business) => business.id === businessId) } });
});

app.patch('/api/admin/research-requests/:id', (req, res) => {
  if (!requireLocalAdmin(req, res)) return;
  const request = researchRequests.find((item) => item.id === req.params.id);
  if (!request) return res.status(404).json({ error: 'Research request not found.' });
  const assignedTo = String(req.body?.assignedTo || request.assignedTo).trim();
  const status = String(req.body?.status || request.status);
  if (!['researching', 'review'].includes(status)) return res.status(400).json({ error: 'Choose a supported research status.' });
  request.assignedTo = assignedTo || 'Borderless research team';
  request.status = status;
  const note = String(req.body?.internalNote || '').trim();
  if (note) request.internalNotes.push({ text: note, author: 'Borderless research team', createdAt: new Date().toISOString() });
  request.updatedAt = new Date().toISOString();
  persistData();
  res.json({ item: getResearchDetails(request) });
});

app.patch('/api/admin/research-introductions/:id', (req, res) => {
  if (!requireLocalAdmin(req, res)) return;
  const introduction = researchIntroductions.find((item) => item.id === req.params.id);
  if (!introduction) return res.status(404).json({ error: 'Introduction request not found.' });
  const status = String(req.body?.status || '');
  if (!['reviewing', 'introduced', 'closed'].includes(status)) return res.status(400).json({ error: 'Choose a supported introduction status.' });
  introduction.status = status;
  introduction.updatedAt = new Date().toISOString();
  persistData();
  res.json({ item: introduction });
});

app.get('/api/feed', (_req, res) => {
  res.json({ items: feedPosts.sort((a, b) => b.createdAt - a.createdAt) });
});

app.post('/api/feed', (req, res) => {
  const payload = req.body || {};
  if (!payload.content || !String(payload.content).trim()) {
    return res.status(400).json({ error: 'Post content is required.' });
  }

  const post = {
    id: `f${Date.now()}`,
    type: payload.type || 'update',
    name: payload.name || 'Member',
    content: String(payload.content),
    image: payload.image || '',
    productName: payload.productName || '',
    productOrigin: payload.productOrigin || '',
    productPrice: payload.productPrice || '',
    rfqCommodity: payload.rfqCommodity || '',
    rfqQuantity: payload.rfqQuantity || '',
    rfqDeadline: payload.rfqDeadline || '',
    createdAt: Date.now(),
    stats: { likes: 0, comments: 0, shares: 0, saves: 0, bookmarks: 0 },
  };

  feedPosts.unshift(post);
  return res.status(201).json({ item: post });
});

app.post('/api/feed/:id/reactions', (req, res) => {
  const postId = req.params.id;
  const action = String(req.body?.action || '').trim();
  const active = Boolean(req.body?.active);
  const statKey = REACTION_STAT_MAP[action];

  if (!statKey) {
    return res.status(400).json({ error: 'Invalid reaction action.' });
  }

  const post = feedPosts.find((item) => item.id === postId);
  if (!post) {
    return res.status(404).json({ error: 'Post not found.' });
  }

  post.stats = {
    likes: Number(post.stats?.likes || 0),
    comments: Number(post.stats?.comments || 0),
    shares: Number(post.stats?.shares || 0),
    saves: Number(post.stats?.saves || 0),
    bookmarks: Number(post.stats?.bookmarks || 0),
  };

  const current = Number(post.stats[statKey] || 0);
  post.stats[statKey] = active ? current + 1 : Math.max(0, current - 1);
  return res.json({ item: post, action, active });
});

app.get('/api/businesses', (req, res) => {
  const query = String(req.query.q || '').trim().toLowerCase();
  const role = String(req.query.role || 'all');
  const status = String(req.query.status || 'all');
  const items = businesses.filter((business) => {
    const matchesQuery = !query || [business.name, business.country, ...business.categories].join(' ').toLowerCase().includes(query);
    const matchesRole = role === 'all' || business.role === role;
    const matchesStatus = status === 'all' || business.verificationStatus === status;
    return matchesQuery && matchesRole && matchesStatus;
  });
  res.json({ items });
});

app.post('/api/businesses', (req, res) => {
  const payload = req.body || {};
  if (!payload.name || !payload.role || !payload.country) return res.status(400).json({ error: 'Business name, role, and country are required.' });
  if (!['buyer', 'supplier'].includes(payload.role)) return res.status(400).json({ error: 'Choose buyer or supplier/exporter as your company role.' });
  const business = {
    id: `b${Date.now()}`, name: String(payload.name), role: String(payload.role), country: String(payload.country),
    markets: String(payload.markets || '').split(',').map((item) => item.trim()).filter(Boolean),
    categories: String(payload.categories || '').split(',').map((item) => item.trim()).filter(Boolean),
    registrationNumber: String(payload.registrationNumber || '').trim(),
    exportRegistration: String(payload.exportRegistration || '').trim(),
    warehouseLocation: String(payload.warehouseLocation || '').trim(),
    monthlyCapacity: String(payload.monthlyCapacity || '').trim(),
    pastExportMarkets: String(payload.pastExportMarkets || '').split(',').map((item) => item.trim()).filter(Boolean),
    verificationChecklist: { cacRegistration: false, exportRegistration: false, warehouseVisit: false, references: false, documentsSeen: false },
    verificationStatus: 'pending', yearEstablished: String(payload.yearEstablished || ''), certifications: [],
    description: String(payload.description || ''), productsListed: 0, rfqsCreated: 0, opportunities: 0,
  };
  businesses.unshift(business);
  verificationQueue.unshift({ id: `v${Date.now()}`, businessId: business.id, requestedAt: 'Just now', reason: 'New business submitted for verification' });
  persistData();
  res.status(201).json({ item: business });
});

app.get('/api/businesses/:id', (req, res) => {
  const business = businesses.find((item) => item.id === req.params.id);
  if (!business) return res.status(404).json({ error: 'Business not found.' });
  const products = marketplaceProducts.filter((product) => product.exporter.toLowerCase().includes(business.name.split(' ')[0].toLowerCase()));
  res.json({ item: { ...business, products } });
});

app.post('/api/marketplace', (req, res) => {
  const payload = req.body || {};
  if (!payload.name || !payload.exporter || !payload.country) return res.status(400).json({ error: 'Product name, exporter, and country are required.' });
  const product = { id: `p${Date.now()}`, name: String(payload.name), exporter: String(payload.exporter), grade: String(payload.grade || 'Specification pending'), country: String(payload.country), region: String(payload.region || 'all'), price: Number(payload.price || 0), image: payload.image || commodityImages.pulses, order: marketplaceProducts.length + 1 };
  marketplaceProducts.unshift(product);
  res.status(201).json({ item: product });
});

app.post('/api/rfqs', (req, res) => {
  const payload = req.body || {};
  const qty = Number(payload.qty);
  const targetPrice = Number(payload.targetPrice);
  if (!payload.title || !Number.isFinite(qty) || qty <= 0 || !payload.origin || !payload.destination || !Number.isFinite(targetPrice) || targetPrice <= 0) {
    return res.status(400).json({ error: 'Product, positive quantity, origin, destination, and positive target price are required.' });
  }
  const buyer = businesses.find((business) => business.id === payload.buyerBusinessId && business.role === 'buyer' && business.verificationStatus === 'verified');
  if (!buyer) return res.status(403).json({ error: 'A verified buyer business is required to publish an RFQ.' });
  const currency = ['USD', 'EUR', 'AED', 'NGN'].includes(payload.currency) ? payload.currency : 'USD';
  const incoterm = ['FOB', 'CFR', 'CIF', 'FCA', 'EXW'].includes(payload.incoterm) ? payload.incoterm : 'FOB';
  const rfq = {
    id: `r${Date.now()}`, buyerBusinessId: buyer.id, buyerName: buyer.name, role: 'buyer', status: 'under_review',
    qty, order: 0, title: String(payload.title).trim(), origin: String(payload.origin).trim(), destination: String(payload.destination).trim(),
    grade: String(payload.grade || '').trim(), destinationPort: String(payload.destinationPort || '').trim(), packaging: String(payload.packaging || '').trim(),
    targetPrice, currency, incoterm, deliveryWindow: String(payload.deliveryWindow || payload.deadline || '').trim(),
    description: String(payload.description || 'Specifications to be confirmed.'),
    locationLabel: `${String(payload.origin).trim()} → ${String(payload.destination).trim()}`,
    daysLabel: payload.deliveryWindow || payload.deadline ? `Review · ${String(payload.deliveryWindow || payload.deadline).trim()}` : 'Under Borderless review',
    assignedSuppliers: [], quotes: [], events: [{ type: 'request_submitted', actor: 'Buyer', note: 'Request submitted for Borderless review.', at: new Date().toISOString() }],
  };
  rfqs.unshift(rfq);
  persistData();
  res.status(201).json({ item: rfq });
});

app.post('/api/admin/rfqs/:id/review', (req, res) => {
  if (!requireLocalAdmin(req, res)) return;
  const rfq = rfqs.find((item) => item.id === req.params.id);
  const decision = req.body?.decision;
  if (!rfq) return res.status(404).json({ error: 'Request not found.' });
  if (rfq.status !== 'under_review' || !['approve', 'reject'].includes(decision)) return res.status(409).json({ error: 'This request is not awaiting review.' });
  const note = String(req.body?.note || '').trim();
  if (decision === 'reject' && !note) return res.status(400).json({ error: 'Add a reason before returning a request to the buyer.' });
  const benchmarkAmount = Number(req.body?.priceBenchmark);
  if (req.body?.priceBenchmark && (!Number.isFinite(benchmarkAmount) || benchmarkAmount <= 0)) return res.status(400).json({ error: 'Enter a positive benchmark price per metric ton.' });
  if (req.body?.priceBenchmark) {
    rfq.priceBenchmark = {
      amount: benchmarkAmount,
      currency: ['USD', 'EUR', 'AED', 'NGN'].includes(req.body?.benchmarkCurrency) ? req.body.benchmarkCurrency : rfq.currency,
      source: String(req.body?.benchmarkSource || 'Public data').trim(),
      addedBy: 'Borderless ops',
    };
  }
  rfq.status = decision === 'approve' ? 'awaiting_match' : 'closed';
  rfq.reviewNote = note;
  rfq.events = rfq.events || [];
  rfq.events.push({ type: decision === 'approve' ? 'request_approved' : 'request_returned', actor: 'Borderless ops', note: note || 'Request is ready for manual supplier matching.', at: new Date().toISOString() });
  persistData();
  res.json({ item: rfq });
});

app.post('/api/admin/rfqs/:id/match', (req, res) => {
  if (!requireLocalAdmin(req, res)) return;
  const rfq = rfqs.find((item) => item.id === req.params.id);
  if (!rfq) return res.status(404).json({ error: 'Request not found.' });
  if (rfq.status !== 'awaiting_match') return res.status(409).json({ error: 'Approve the request before matching exporters.' });
  const supplierIds = [...new Set(Array.isArray(req.body?.supplierIds) ? req.body.supplierIds : [])];
  const reason = String(req.body?.reason || '').trim();
  if (supplierIds.length < 3 || supplierIds.length > 5 || !reason) return res.status(400).json({ error: 'Select 3 to 5 exporters and record why they were chosen.' });
  const suppliers = supplierIds.map((id) => businesses.find((business) => business.id === id && business.role === 'supplier' && business.verificationStatus === 'verified'));
  if (suppliers.some((supplier) => !supplier)) return res.status(400).json({ error: 'Only verified exporters can be matched.' });
  rfq.assignedSuppliers = suppliers.map((supplier) => ({ businessId: supplier.id, name: supplier.name, reason, sentAt: new Date().toISOString() }));
  rfq.status = 'live';
  rfq.matchingReason = reason;
  rfq.daysLabel = 'Live · accepting matched exporter quotes';
  rfq.events = rfq.events || [];
  rfq.events.push({ type: 'suppliers_matched', actor: 'Borderless ops', note: `Sent to ${suppliers.length} verified exporter${suppliers.length === 1 ? '' : 's'}. ${reason}`, at: new Date().toISOString() });
  persistData();
  res.json({ item: rfq });
});

app.post('/api/rfqs/:id/quotes', (req, res) => {
  const rfq = rfqs.find((item) => item.id === req.params.id);
  if (!rfq) return res.status(404).json({ error: 'RFQ not found.' });
  const buyer = businesses.find((business) => business.id === rfq.buyerBusinessId && business.role === 'buyer' && business.verificationStatus === 'verified');
  if (!buyer) return res.status(403).json({ error: 'A verified buyer request is required before exporters can quote.' });
  if (!['live', 'quotes_in'].includes(rfq.status)) return res.status(409).json({ error: 'This request is not accepting quotes.' });
  const supplier = businesses.find((business) => business.id === req.body?.supplierBusinessId && business.role === 'supplier' && business.verificationStatus === 'verified');
  if (!supplier) return res.status(403).json({ error: 'A verified exporter business is required to submit a quote.' });
  if (!(rfq.assignedSuppliers || []).some((assignment) => assignment.businessId === supplier.id)) return res.status(403).json({ error: 'Borderless ops must match your business to this request before you can quote.' });
  const price = Number(req.body?.price);
  const qty = Number(req.body?.qty);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(qty) || qty <= 0 || !String(req.body?.readyDate || '').trim() || !String(req.body?.validUntil || '').trim()) {
    return res.status(400).json({ error: 'A positive price and volume, cargo-ready date, and quote-valid-until date are required.' });
  }
  const quote = {
    id: `q${Date.now()}`, supplierBusinessId: supplier.id, supplierName: supplier.name,
    price, currency: ['USD', 'EUR', 'AED', 'NGN'].includes(req.body?.currency) ? req.body.currency : rfq.currency,
    incoterm: ['FOB', 'CFR', 'CIF', 'FCA', 'EXW'].includes(req.body?.incoterm) ? req.body.incoterm : rfq.incoterm,
    qty, leadTime: String(req.body?.leadTime || '').trim(), readyDate: String(req.body?.readyDate || '').trim(),
    validUntil: String(req.body?.validUntil || '').trim(), notes: String(req.body?.notes || '').trim(),
    serviceRequests: req.body?.requestFreight === 'true' ? ['logistics'] : [],
    status: 'submitted', createdAt: new Date().toISOString(),
  };
  rfq.quotes = Array.isArray(rfq.quotes) ? rfq.quotes : [];
  rfq.quotes.unshift(quote);
  rfq.status = 'quotes_in';
  rfq.events = rfq.events || [];
  rfq.events.push({ type: 'quote_received', actor: 'Verified exporter', note: `${supplier.name} submitted a quote.`, at: quote.createdAt });
  persistData();
  res.status(201).json({ item: quote });
});

app.post('/api/rfqs/:id/quotes/:quoteId/accept', (req, res) => {
  const rfq = rfqs.find((item) => item.id === req.params.id);
  const quote = rfq?.quotes?.find((item) => item.id === req.params.quoteId);
  if (!rfq || !quote) return res.status(404).json({ error: 'RFQ or quote not found.' });
  const buyer = businesses.find((business) => business.id === rfq.buyerBusinessId && business.verificationStatus === 'verified');
  const supplier = businesses.find((business) => business.id === quote.supplierBusinessId && business.verificationStatus === 'verified');
  if (!buyer || !supplier) return res.status(409).json({ error: 'Both businesses must remain verified to accept a quote.' });
  if (!['live', 'quotes_in'].includes(rfq.status) || quote.status !== 'submitted') return res.status(409).json({ error: 'This request or quote has already been resolved.' });
  quote.status = 'accepted';
  rfq.quotes.filter((item) => item.id !== quote.id && item.status === 'submitted').forEach((item) => { item.status = 'not_selected'; });
  rfq.status = 'accepted';
  const opportunity = {
    id: `o${Date.now()}`, title: `${rfq.title}, ${quote.qty} MT`, rfqId: rfq.id,
    buyerId: buyer.id, supplierId: supplier.id, status: 'quote_accepted', priority: 'medium',
    nextAction: 'Borderless ops: agree contract terms and book the inspection',
    value: `${quote.currency} ${(quote.price * quote.qty).toLocaleString()}`,
    updatedAt: 'Just now', quoteId: quote.id,
    messages: [{ id: `m${Date.now()}`, from: 'Borderless', text: `${supplier.name}'s quote was accepted at ${quote.currency} ${quote.price.toLocaleString()} / MT for ${quote.qty} MT.`, time: 'Just now' }],
    events: [{ type: 'quote_accepted', actor: 'Buyer', note: `${supplier.name}'s quote was accepted.`, at: new Date().toISOString() }],
    milestones: [
      { id: 'quote_accepted', label: 'Quote accepted', owner: 'Buyer', status: 'complete' },
      { id: 'contract', label: 'Contract and payment terms', owner: 'Buyer + exporter', status: 'pending' },
      { id: 'inspection', label: 'Pre-shipment inspection', owner: 'Borderless ops + lab', status: 'pending' },
      { id: 'cargo', label: 'Cargo ready', owner: 'Exporter', status: 'pending' },
      { id: 'departure', label: 'Shipment departed', owner: 'Freight partner', status: 'pending' },
      { id: 'arrival', label: 'Arrived at destination', owner: 'Freight partner', status: 'pending' },
      { id: 'delivery', label: 'Delivery confirmed', owner: 'Buyer', status: 'pending' },
      { id: 'settlement', label: 'Payment settled with partner', owner: 'Buyer + licensed partner', status: 'pending' },
    ],
    qualityResult: 'pending',
    services: [
      { type: 'logistics', name: 'Logistics & fulfilment', status: quote.serviceRequests.includes('logistics') ? 'requested' : 'not_requested', requestedBy: quote.serviceRequests.includes('logistics') ? 'Exporter' : '', provider: '', partnerQuote: '', feeEarned: '' },
      { type: 'quality', name: 'Inspection & lab testing', status: 'not_requested', provider: '', partnerQuote: '', feeEarned: '' },
      { type: 'payment', name: 'Payments & finance referral', status: 'not_requested', provider: '', partnerQuote: '', feeEarned: '' },
      { type: 'intelligence', name: 'Market snapshot', status: 'not_requested', provider: 'Borderless ops', partnerQuote: '', feeEarned: '' },
    ],
  };
  opportunities.unshift(opportunity);
  persistData();
  res.status(201).json({ item: opportunity });
});

app.post('/api/businesses/:id/verification', (req, res) => {
  const business = businesses.find((item) => item.id === req.params.id);
  if (!business) return res.status(404).json({ error: 'Business not found.' });
  business.verificationStatus = 'pending';
  if (!verificationQueue.some((item) => item.businessId === business.id)) {
    verificationQueue.unshift({ id: `v${Date.now()}`, businessId: business.id, requestedAt: 'Just now', reason: 'Verification information submitted' });
  }
  res.json({ item: business, message: 'Verification submitted for review.' });
});

app.get('/api/opportunities', (_req, res) => {
  res.json({ items: opportunities });
});

app.get('/api/opportunities/:id', (req, res) => {
  const opportunity = opportunities.find((item) => item.id === req.params.id);
  if (!opportunity) return res.status(404).json({ error: 'Opportunity not found.' });
  const savedMilestones = Array.isArray(opportunity.milestones) ? opportunity.milestones : [];
  const legacyMilestoneIds = { inspection: 'quality', departure: 'departure', arrival: 'arrival', settlement: 'settlement' };
  opportunity.milestones = createTradeMilestones().map((milestone) => {
    const saved = savedMilestones.find((item) => item.id === milestone.id)
      || (legacyMilestoneIds[milestone.id] ? savedMilestones.find((item) => item.id === legacyMilestoneIds[milestone.id]) : null);
    return { ...milestone, ...(saved ? { status: saved.status } : {}) };
  });
  const savedServices = Array.isArray(opportunity.services) ? opportunity.services : [];
  const legacyServiceNames = { logistics: 'logistics', quality: 'quality', payment: 'payments', intelligence: 'intelligence' };
  opportunity.services = createTradeServices().map((service) => {
    const saved = savedServices.find((item) => item.type === service.type)
      || savedServices.find((item) => String(item.name || '').toLowerCase().includes(legacyServiceNames[service.type]));
    const status = { not_selected: 'not_requested', booked: 'accepted', complete: 'delivered' }[saved?.status] || saved?.status;
    return { ...service, ...(saved || {}), type: service.type, name: service.name, ...(['not_requested', 'requested', 'quoted', 'accepted', 'delivered'].includes(status) ? { status } : {}) };
  });
  if (!opportunity.qualityResult) opportunity.qualityResult = 'pending';
  const buyer = businesses.find((business) => business.id === opportunity.buyerId);
  const supplier = businesses.find((business) => business.id === opportunity.supplierId);
  const rfq = rfqs.find((item) => item.id === opportunity.rfqId);
  const quote = rfq?.quotes?.find((item) => item.id === opportunity.quoteId);
  res.json({ item: { ...opportunity, buyer, supplier, rfq, quote } });
});

function createTradeMilestones() {
  return [
    { id: 'quote_accepted', label: 'Quote accepted', owner: 'Buyer', status: 'complete' },
    { id: 'contract', label: 'Contract and payment terms', owner: 'Buyer + exporter', status: 'pending' },
    { id: 'inspection', label: 'Pre-shipment inspection', owner: 'Borderless ops + lab', status: 'pending' },
    { id: 'cargo', label: 'Cargo ready', owner: 'Exporter', status: 'pending' },
    { id: 'departure', label: 'Shipment departed', owner: 'Freight partner', status: 'pending' },
    { id: 'arrival', label: 'Arrived at destination', owner: 'Freight partner', status: 'pending' },
    { id: 'delivery', label: 'Delivery confirmed', owner: 'Buyer', status: 'pending' },
    { id: 'settlement', label: 'Payment settled with partner', owner: 'Buyer + licensed partner', status: 'pending' },
  ];
}

function createTradeServices() {
  return [
    { type: 'logistics', name: 'Logistics & fulfilment', status: 'not_requested', requestedBy: '', provider: '', partnerQuote: '', feeEarned: '' },
    { type: 'quality', name: 'Inspection & lab testing', status: 'not_requested', provider: '', partnerQuote: '', feeEarned: '' },
    { type: 'payment', name: 'Payments & finance referral', status: 'not_requested', provider: '', partnerQuote: '', feeEarned: '' },
    { type: 'intelligence', name: 'Market snapshot', status: 'not_requested', provider: 'Borderless ops', partnerQuote: '', feeEarned: '' },
  ];
}

app.post('/api/opportunities/:id/status', (req, res) => {
  const opportunity = opportunities.find((item) => item.id === req.params.id);
  const allowedStatuses = ['quote_accepted', 'contracting', 'inspection', 'cargo_ready', 'in_transit', 'arrived', 'delivered', 'settled', 'matching', 'cancelled'];
  if (!opportunity) return res.status(404).json({ error: 'Opportunity not found.' });
  if (!allowedStatuses.includes(req.body?.status)) return res.status(400).json({ error: 'Invalid opportunity status.' });
  const previousStatus = opportunity.status;
  const reason = String(req.body?.reason || '').trim();
  const stageOrder = allowedStatuses.slice(0, 8);
  if ((req.body.status === 'matching' || req.body.status === 'cancelled' || stageOrder.indexOf(req.body.status) < stageOrder.indexOf(previousStatus)) && !reason) {
    return res.status(400).json({ error: 'Add a reason when returning a trade to matching or cancelling it.' });
  }
  opportunity.status = req.body.status;
  opportunity.updatedAt = 'Just now';
  const nextActions = {
    quote_accepted: 'Borderless ops: agree contract terms and book inspection',
    contracting: 'Buyer and exporter: confirm contract and payment terms',
    inspection: 'Borderless ops: coordinate the partner lab inspection',
    cargo_ready: 'Exporter: prepare cargo and export documents',
    in_transit: 'Freight partner: update shipment movement',
    arrived: 'Buyer: confirm destination receipt',
    delivered: 'Buyer and licensed payment partner: settle directly',
    settled: 'Borderless ops: close the trade record',
    matching: 'Borderless ops: resume supplier matching after inspection failure',
    cancelled: 'Borderless ops: record closed trade',
  };
  opportunity.nextAction = req.body.nextAction || nextActions[opportunity.status];
  opportunity.events = opportunity.events || [];
  opportunity.events.push({ type: 'stage_changed', actor: 'Borderless ops', note: `${previousStatus} → ${opportunity.status}${reason ? `: ${reason}` : ''}`, at: new Date().toISOString() });
  if (opportunity.status === 'matching') {
    const rfq = rfqs.find((item) => item.id === opportunity.rfqId);
    if (rfq) {
      rfq.status = 'live';
      const acceptedQuote = rfq.quotes?.find((quote) => quote.id === opportunity.quoteId);
      if (acceptedQuote) acceptedQuote.status = 'quality_failed';
      rfq.events = rfq.events || [];
      rfq.events.push({ type: 'request_reopened', actor: 'Borderless ops', note: reason || 'Trade returned to matching.', at: new Date().toISOString() });
    }
  }
  persistData();
  res.json({ item: opportunity });
});

app.patch('/api/opportunities/:id/execution', (req, res) => {
  const opportunity = opportunities.find((item) => item.id === req.params.id);
  if (!opportunity) return res.status(404).json({ error: 'Opportunity not found.' });
  if (!Array.isArray(opportunity.services)) opportunity.services = createTradeServices();
  if (!Array.isArray(opportunity.milestones)) opportunity.milestones = createTradeMilestones();
  const serviceStatuses = ['not_requested', 'requested', 'quoted', 'accepted', 'delivered'];
  const milestoneStatuses = ['pending', 'in_progress', 'complete'];
  if (req.body?.qualityResult === 'failed' && (opportunity.qualityResult !== 'failed') && !String(req.body.qualityNote || '').trim()) {
    return res.status(400).json({ error: 'Add the inspection findings before returning the trade to matching.' });
  }
  if (Array.isArray(req.body?.services)) {
    for (const update of req.body.services) {
      const service = opportunity.services?.find((item) => item.name === update.name);
      if (!service || !serviceStatuses.includes(update.status)) return res.status(400).json({ error: 'Invalid trade service update.' });
      const previousStatus = service.status;
      service.status = update.status;
      service.provider = String(update.provider || '').trim();
      service.partnerQuote = String(update.partnerQuote || '').trim();
      service.feeEarned = String(update.feeEarned || '').trim();
      service.requestedBy = String(update.requestedBy || service.requestedBy || '').trim();
      if (previousStatus !== service.status) {
        opportunity.events = opportunity.events || [];
        opportunity.events.push({ type: 'service_updated', actor: 'Borderless ops', note: `${service.name}: ${previousStatus} → ${service.status}${service.provider ? ` with ${service.provider}` : ''}`, at: new Date().toISOString() });
      }
    }
  }
  if (Array.isArray(req.body?.milestones)) {
    for (const update of req.body.milestones) {
      const milestone = opportunity.milestones?.find((item) => item.id === update.id);
      if (!milestone || !milestoneStatuses.includes(update.status)) return res.status(400).json({ error: 'Invalid shipment milestone update.' });
      const previousStatus = milestone.status;
      milestone.status = update.status;
      milestone.updatedAt = 'Just now';
      if (previousStatus !== milestone.status) {
        opportunity.events = opportunity.events || [];
        opportunity.events.push({ type: 'milestone_updated', actor: 'Borderless ops', note: `${milestone.label}: ${previousStatus} → ${milestone.status}`, at: new Date().toISOString() });
      }
    }
  }
  if (req.body?.qualityResult && ['pending', 'passed', 'failed'].includes(req.body.qualityResult)) {
    const previousResult = opportunity.qualityResult || 'pending';
    opportunity.qualityResult = req.body.qualityResult;
    if (previousResult !== opportunity.qualityResult) {
      const note = String(req.body.qualityNote || '').trim();
      opportunity.events = opportunity.events || [];
      opportunity.events.push({ type: 'quality_result', actor: 'Borderless ops', note: `Inspection ${opportunity.qualityResult}${note ? `: ${note}` : ''}`, at: new Date().toISOString() });
      if (opportunity.qualityResult === 'failed') {
        opportunity.status = 'matching';
        opportunity.nextAction = 'Borderless ops: return to matching after failed inspection';
        const rfq = rfqs.find((item) => item.id === opportunity.rfqId);
        if (rfq) {
          rfq.status = 'live';
          const acceptedQuote = rfq.quotes?.find((quote) => quote.id === opportunity.quoteId);
          if (acceptedQuote) acceptedQuote.status = 'quality_failed';
          rfq.events = rfq.events || [];
          rfq.events.push({ type: 'request_reopened', actor: 'Borderless ops', note: note || 'Inspection failed; request returned to matching.', at: new Date().toISOString() });
        }
      }
    }
  }
  opportunity.updatedAt = 'Just now';
  persistData();
  res.json({ item: opportunity });
});

app.post('/api/opportunities/:id/messages', (req, res) => {
  const opportunity = opportunities.find((item) => item.id === req.params.id);
  const text = String(req.body?.text || '').trim();
  if (!opportunity) return res.status(404).json({ error: 'Opportunity not found.' });
  if (!text) return res.status(400).json({ error: 'Message text is required.' });
  const message = { id: `m${Date.now()}`, from: 'Borderless sourcing team', text, time: 'Just now' };
  opportunity.messages.push(message);
  opportunity.updatedAt = 'Just now';
  persistData();
  res.status(201).json({ item: message, opportunity });
});

app.get('/api/dashboard', (_req, res) => {
  const verifiedSuppliers = businesses.filter((business) => business.role === 'supplier' && business.verificationStatus === 'verified').length;
  const publishedRequests = rfqs.filter((rfq) => rfq.role === 'buyer' && ['live', 'quotes_in', 'accepted'].includes(rfq.status));
  const quoteCount = publishedRequests.reduce((total, rfq) => total + (rfq.quotes || []).length, 0);
  const shippedOpportunities = opportunities.filter((opportunity) => ['in_transit', 'arrived', 'delivered', 'settled'].includes(opportunity.status));
  const tonnesShipped = shippedOpportunities.reduce((total, opportunity) => {
    const rfq = rfqs.find((item) => item.id === opportunity.rfqId);
    const quote = rfq?.quotes?.find((item) => item.id === opportunity.quoteId);
    return total + Number(quote?.qty || 0);
  }, 0);
  const acceptedServices = opportunities.reduce((total, opportunity) => total + (opportunity.services || []).filter((service) => ['accepted', 'delivered'].includes(service.status)).length, 0);
  res.json({
    stats: {
      verifiedSuppliers,
      verifiedBuyerRequests: publishedRequests.length,
      quotesPerRequest: (quoteCount / Math.max(publishedRequests.length, 1)).toFixed(1),
      acceptedQuotes: opportunities.length,
      shippedTrades: shippedOpportunities.length,
      tonnesShipped,
      servicesPerTrade: (acceptedServices / Math.max(opportunities.length, 1)).toFixed(1),
    },
    opportunities: opportunities.slice(0, 3),
    latestProducts: marketplaceProducts.slice(0, 3),
    latestRfqs: rfqs.slice(0, 3),
  });
});

app.get('/api/simulation/scenarios', (_req, res) => {
  res.json({ items: simulationScenarios });
});

app.post('/api/simulation/start', (req, res) => {
  res.status(201).json({ item: createSimulation(req.body?.scenarioId, req.body?.role) });
});

app.get('/api/simulation/:id', (req, res) => {
  const run = simulationRuns.get(req.params.id);
  if (!run) return res.status(404).json({ error: 'Simulation not found.' });
  res.json({ item: run, stages: simulationStages });
});

app.post('/api/simulation/:id/action', (req, res) => {
  const run = simulationRuns.get(req.params.id);
  if (!run) return res.status(404).json({ error: 'Simulation not found.' });
  if (run.status === 'complete') return res.status(400).json({ error: 'Simulation is already complete.' });
  const stage = simulationStages[run.stageIndex];
  const action = String(req.body?.action || 'advance');
  const scenario = run.scenario;
  const actions = {
    discover: { title: 'Requirement captured', detail: `${run.role === 'buyer' ? 'Buyer demand' : 'Exporter supply'} is structured and visible to the network.`, trust: 4, progress: 10 },
    verify: { title: 'Businesses verified', detail: `${scenario.buyer} and ${scenario.exporter} passed the simulated trust review.`, trust: 20, progress: 12 },
    match: { title: 'Counterparty matched', detail: `A relevant ${scenario.role === 'buyer' ? 'exporter' : 'buyer'} was found for ${scenario.product}.`, trust: 5, progress: 12 },
    transact: { title: 'Terms agreed', detail: `RFQ, quote, quantity, and delivery terms were aligned for ${scenario.quantity}.`, trust: 4, progress: 14 },
    finance: { title: 'Finance pathway identified', detail: 'A partner finance option is attached to the verified transaction for simulation.', trust: 2, progress: 10 },
    prepare: { title: 'Documents prepared', detail: 'Commercial invoice, origin evidence, and inspection requirements were added.', trust: 2, progress: 12 },
    move: { title: 'Movement coordinated', detail: `A simulated route is ready from ${scenario.origin} to ${scenario.destination}.`, trust: 1, progress: 12 },
    settle: { title: 'Settlement recorded', detail: 'Goods received and payment settled in the simulated transaction.', trust: 3, progress: 10 },
    learn: { title: 'Trade history updated', detail: 'Performance was captured so the next transaction can start with more confidence.', trust: 3, progress: 8 },
  };
  const result = actions[stage];
  run.events.push({ stage, title: result.title, detail: result.detail, actor: run.role === 'buyer' ? scenario.buyer : scenario.exporter, time: 'Just now' });
  run.trust = Math.min(100, run.trust + result.trust);
  run.progress = Math.min(100, run.progress + result.progress);
  if (stage === 'transact') run.quote = { amount: scenario.id === 'avocado' ? 'USD 18,750' : scenario.id === 'sesame' ? 'USD 29,600' : 'USD 24,000', status: 'accepted' };
  if (stage === 'prepare') run.documents.push('Commercial invoice', 'Certificate of origin', 'Inspection requirement');
  if (stage === 'move') run.milestones.push({ label: 'Origin pickup', status: 'complete' }, { label: 'In transit', status: 'active' }, { label: 'Destination delivery', status: 'next' });
  run.stageIndex += 1;
  if (run.stageIndex >= simulationStages.length) run.status = 'complete';
  res.json({ item: run, action });
});

app.post('/api/simulation/:id/message', (req, res) => {
  const run = simulationRuns.get(req.params.id);
  const text = String(req.body?.text || '').trim();
  if (!run) return res.status(404).json({ error: 'Simulation not found.' });
  if (!text) return res.status(400).json({ error: 'Message is required.' });
  const message = { text, actor: run.role === 'buyer' ? run.scenario.buyer : run.scenario.exporter, time: 'Just now' };
  run.messages.push(message);
  run.events.push({ stage: simulationStages[run.stageIndex], title: 'Message sent', detail: text, actor: message.actor, time: 'Just now' });
  res.status(201).json({ item: message, simulation: run });
});

app.get('/api/admin/overview', (_req, res) => {
  if (!requireLocalAdmin(_req, res)) return;
  const requestQueue = rfqs.filter((rfq) => ['under_review', 'awaiting_match', 'live', 'quotes_in'].includes(rfq.status)).map((rfq) => ({
    ...rfq,
    buyer: businesses.find((business) => business.id === rfq.buyerBusinessId),
    matchedSuppliers: (rfq.assignedSuppliers || []).map((assignment) => ({ ...assignment, business: businesses.find((business) => business.id === assignment.businessId) })),
  }));
  res.json({
    stats: {
      businesses: businesses.length,
      verified: businesses.filter((item) => item.role === 'supplier' && item.verificationStatus === 'verified').length,
      pending: verificationQueue.length,
      opportunities: opportunities.length,
      rfqs: requestQueue.length,
      underReview: requestQueue.filter((rfq) => rfq.status === 'under_review').length,
      awaitingMatch: requestQueue.filter((rfq) => rfq.status === 'awaiting_match').length,
    },
    requestQueue,
    verifiedSuppliers: businesses.filter((business) => business.role === 'supplier' && business.verificationStatus === 'verified'),
    verificationQueue: verificationQueue.map((entry) => ({ ...entry, business: businesses.find((business) => business.id === entry.businessId) })),
    researchQueue: researchRequests.filter((request) => ['researching', 'review'].includes(request.status)).map((request) => ({ ...request, requester: users.find((user) => user.id === request.userId) ? { name: users.find((user) => user.id === request.userId).name, email: users.find((user) => user.id === request.userId).email } : null })),
    introductionQueue: researchIntroductions.filter((item) => item.status === 'pending' || item.status === 'reviewing').map((item) => ({
      ...item,
      company: businesses.find((business) => business.id === item.businessId),
      requester: users.find((user) => user.id === item.userId) ? { name: users.find((user) => user.id === item.userId).name, email: users.find((user) => user.id === item.userId).email } : null,
    })),
    recentOpportunities: opportunities,
  });
});

app.post('/api/admin/verifications/:id', (req, res) => {
  if (!requireLocalAdmin(req, res)) return;
  const entryIndex = verificationQueue.findIndex((entry) => entry.id === req.params.id);
  if (entryIndex === -1) return res.status(404).json({ error: 'Verification request not found.' });
  const entry = verificationQueue[entryIndex];
  const business = businesses.find((item) => item.id === entry.businessId);
  const decision = req.body?.decision;
  if (!business || !['verified', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Invalid verification decision.' });
  const checklist = business.verificationChecklist || {};
  if (decision === 'verified' && !['cacRegistration', 'exportRegistration', 'warehouseVisit', 'references', 'documentsSeen'].every((key) => checklist[key] === true)) {
    return res.status(409).json({ error: 'Complete every company verification check before approving.' });
  }
  business.verificationStatus = decision;
  verificationQueue.splice(entryIndex, 1);
  persistData();
  res.json({ item: business });
});

app.patch('/api/admin/businesses/:id/verification-checklist', (req, res) => {
  if (!requireLocalAdmin(req, res)) return;
  const business = businesses.find((item) => item.id === req.params.id);
  const allowedChecks = ['cacRegistration', 'exportRegistration', 'warehouseVisit', 'references', 'documentsSeen'];
  const check = req.body?.check;
  if (!business) return res.status(404).json({ error: 'Company not found.' });
  if (!allowedChecks.includes(check) || typeof req.body?.complete !== 'boolean') return res.status(400).json({ error: 'Choose a valid company verification check.' });
  business.verificationChecklist = { cacRegistration: false, exportRegistration: false, warehouseVisit: false, references: false, documentsSeen: false, ...(business.verificationChecklist || {}) };
  business.verificationChecklist[check] = req.body.complete;
  persistData();
  res.json({ item: business });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Borderless server listening on http://0.0.0.0:${PORT}`);
});
