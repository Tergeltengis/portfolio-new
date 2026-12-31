export type Locale = 'en' | 'mn';
export type Localized = Readonly<Record<Locale, string>>;

export interface Project {
  readonly id: string;
  readonly name: string;
  readonly summary: Localized;
  /** What it was built with, as stated on the previous site. */
  readonly stack: readonly string[];
  /** Omitted when the public page no longer loads. */
  readonly url?: string;
  /** Featured projects get their own stop at sea. The rest anchor together. */
  readonly featured: boolean;
}

export const projects = [
  {
    id: 'iccandle', name: 'ICCandle AI', featured: true, url: 'https://iccandle.ai/', stack: [],
    summary: {
      en: 'An AI trading assistant that reads candlestick charts. It predicts the next candle, weighs the news and recognises patterns so traders can test a strategy.',
      mn: 'Арилжааны графикийг шинжлэх, таамаглахад туслах хиймэл оюун ухаанд суурилсан арилжааны туслах.',
    },
  },
  {
    id: 'talentsnipe', name: 'TalentSnipe', featured: true, url: 'https://www.talentsnipe.com/', stack: [],
    summary: {
      en: 'A private, AI-powered job search. People look around safely and decide how and when their data is shared.',
      mn: 'Хэрэглэгч өөрийн мэдээллийг хэрхэн, хэзээ хуваалцахаа удирдах боломжтой, хиймэл оюунд суурилсан нууцлалтай ажлын хайлтын платформ.',
    },
  },
  {
    id: 'gertu', name: 'Gertu Smart Home', featured: true, url: 'https://apps.apple.com/us/app/gertu-smart/id6748236883',
    stack: ['MQTT', 'Docker', 'Kubernetes', 'FCM / APNS'],
    summary: {
      en: 'The multi-tenant backend behind a smart-home app for homeowner associations: auth, payment callbacks, push and VoIP notifications, and live device updates over MQTT.',
      mn: 'Сууц өмчлөгчдийн холбоонд зориулсан ухаалаг гэрийн аппын олон байгууллага дэмждэг backend: нэвтрэлт, төлбөрийн callback, push болон VoIP мэдэгдэл, MQTT-ээр бодит цагийн шинэчлэл.',
    },
  },
  {
    id: 'plusmongolia', name: 'Plus Mongolia', featured: true, url: 'https://plusmongolia.com/', stack: ['GSAP'],
    summary: {
      en: 'A responsive landing page where the animation does the talking: smooth, interactive GSAP work on top of clean, efficient front-end code.',
      mn: 'GSAP ашигласан, жигд, интерактив хөдөлгөөнтэй, бүх дэлгэцэд тохирох вэб хуудас.',
    },
  },
  {
    id: 'mymot', name: 'MYMOT', featured: true, url: 'https://my.motforex.com', stack: ['Next.js'],
    summary: {
      en: 'The dashboard traders sign in to, built with Next.js.',
      mn: 'Арилжаачдад зориулсан хэрэглэгчийн самбар. Next.js ашиглав.',
    },
  },
  {
    id: 'npm', name: 'NPM packages', featured: true, url: 'https://www.npmjs.com/~tergeltengis', stack: ['TypeScript', 'JavaScript'],
    summary: {
      en: 'Reusable JavaScript and TypeScript packages, published and maintained to make everyday development faster and tidier.',
      mn: 'Хөгжүүлэлтийг хурдан, цэгцтэй болгох зорилгоор нийтэлж, арчилж буй JavaScript, TypeScript сангууд.',
    },
  },
  {
    id: 'motforex', name: 'Motforex web', featured: false, url: 'https://www.motforex.com', stack: [],
    summary: { en: 'Company landing page, redesigned over several versions.', mn: 'Компанийн вэб сайт. Хэд хэдэн хувилбараар шинэчилсэн.' },
  },
  {
    id: 'motacademy', name: 'MOT Academy', featured: false, url: 'https://www.motfxacademy.com', stack: ['GSAP'],
    summary: { en: 'Landing page for a trading academy, animated with GSAP.', mn: 'Арилжааны академийн вэб сайт. GSAP ашиглав.' },
  },
  {
    id: 'detecthcc', name: 'Detect HCC', featured: false, stack: ['GraphQL'],
    summary: { en: 'Software for the Detect HCC study, built on GraphQL.', mn: 'Detect HCC судалгааны программ. GraphQL ашиглав.' },
  },
  {
    id: 'dobuparking', name: 'Dobu parking', featured: false, url: 'https://parkopay.vercel.app', stack: ['.NET'],
    summary: {
      en: 'Desktop app that works out parking fees and takes quick payment. Used at Parko Riviera, Gerlug, Tsengeldekh and Active Garden.',
      mn: 'Хялбар, ухаалаг зогсоолын төлбөрийн систем. Parko Riviera, Gerlug, Tsengeldekh, Active garden хотхонуудад ашигладаг.',
    },
  },
  {
    id: 'handyman', name: 'Handyman service', featured: false, stack: ['Next.js'],
    summary: { en: 'Landing page for a handyman service and its mobile app.', mn: 'Засварын үйлчилгээний вэб сайт ба апп.' },
  },
  {
    id: 'tsogjavkhlan', name: 'Tsogjavkhlan', featured: false, stack: ['React Native'],
    summary: { en: 'Mobile app with its own web admin.', mn: 'Гар утасны аппликейшн, вэб админы хамт.' },
  },
  {
    id: 'rideshare', name: 'RideShare', featured: false, stack: ['React Native'],
    summary: { en: 'Ride-sharing app for phones.', mn: 'Хамтдаа зорчих гар утасны аппликейшн.' },
  },
  {
    id: 'medsoft', name: 'Medsoft', featured: false, url: 'https://bne.medsoft.care/', stack: ['Java Spring', 'Vaadin'],
    summary: { en: 'SaaS product. Worked on version 5.', mn: 'SaaS бүтээгдэхүүн. 5 дахь хувилбар дээр ажилласан.' },
  },
] as const satisfies readonly Project[];

export type ProjectId = (typeof projects)[number]['id'];
