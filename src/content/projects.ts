export type Locale = 'en' | 'mn';
export type Localized = Readonly<Record<Locale, string>>;

export interface Project {
  readonly id: string;
  /** Localized only when the name is a phrase rather than a brand. */
  readonly name: string | Localized;
  readonly summary: Localized;
  /** What it was built with. */
  readonly stack: readonly string[];
  /** Omitted when the public page no longer loads. */
  readonly url?: string;
  /** `own` gets a stop to itself, `fleet` anchors with the other work, `fun` with the side projects. */
  readonly berth: 'own' | 'fleet' | 'fun';
}

export const projects = [
  {
    id: 'iccandle', name: 'ICCandle AI', berth: 'own', url: 'https://iccandle.ai/', stack: [],
    summary: {
      en: 'An AI trading assistant that reads candlestick charts. It predicts the next candle, weighs the news and recognises patterns so traders can test a strategy.',
      mn: 'Арилжааны графикийг шинжлэх, таамаглахад туслах хиймэл оюун ухаанд суурилсан арилжааны туслах.',
    },
  },
  {
    id: 'talentsnipe', name: 'TalentSnipe', berth: 'own', url: 'https://www.talentsnipe.com/', stack: [],
    summary: {
      en: 'A private, AI-powered job search. People look around safely and decide how and when their data is shared.',
      mn: 'Хэрэглэгч өөрийн мэдээллийг хэрхэн, хэзээ хуваалцахаа удирдах боломжтой, хиймэл оюунд суурилсан нууцлалтай ажлын хайлтын платформ.',
    },
  },
  {
    id: 'gertu', name: 'Gertu Smart Home', berth: 'own', url: 'https://apps.apple.com/us/app/gertu-smart/id6748236883',
    stack: ['MQTT', 'Docker', 'Kubernetes', 'FCM / APNS'],
    summary: {
      en: 'The multi-tenant backend behind a smart-home app for homeowner associations: auth, payment callbacks, push and VoIP notifications, and live device updates over MQTT.',
      mn: 'Сууц өмчлөгчдийн холбоонд зориулсан ухаалаг гэрийн аппын олон байгууллага дэмждэг backend: нэвтрэлт, төлбөрийн callback, push болон VoIP мэдэгдэл, MQTT-ээр бодит цагийн шинэчлэл.',
    },
  },
  {
    id: 'plusmongolia', name: 'Plus Mongolia', berth: 'own', url: 'https://plusmongolia.com/', stack: ['GSAP'],
    summary: {
      en: 'A responsive landing page where the animation does the talking: smooth, interactive GSAP work on top of clean, efficient front-end code.',
      mn: 'GSAP ашигласан, жигд, интерактив хөдөлгөөнтэй, бүх дэлгэцэд тохирох вэб хуудас.',
    },
  },
  {
    id: 'mymot', name: 'MYMOT', berth: 'own', url: 'https://my.motforex.com', stack: ['Next.js'],
    summary: {
      en: 'The dashboard traders sign in to, built with Next.js.',
      mn: 'Арилжаачдад зориулсан хэрэглэгчийн самбар. Next.js ашиглав.',
    },
  },
  {
    id: 'npm', name: 'NPM packages', berth: 'own', url: 'https://www.npmjs.com/~tergeltengis', stack: ['TypeScript', 'JavaScript'],
    summary: {
      en: 'Reusable JavaScript and TypeScript packages, published and maintained to make everyday development faster and tidier.',
      mn: 'Хөгжүүлэлтийг хурдан, цэгцтэй болгох зорилгоор нийтэлж, арчилж буй JavaScript, TypeScript сангууд.',
    },
  },
  {
    id: 'motforex', name: 'Motforex web', berth: 'fleet', url: 'https://www.motforex.com', stack: [],
    summary: { en: 'Company landing page, redesigned over several versions.', mn: 'Компанийн вэб сайт. Хэд хэдэн хувилбараар шинэчилсэн.' },
  },
  {
    id: 'motacademy', name: 'MOT Academy', berth: 'fleet', url: 'https://www.motfxacademy.com', stack: ['GSAP'],
    summary: { en: 'Landing page for a trading academy, animated with GSAP.', mn: 'Арилжааны академийн вэб сайт. GSAP ашиглав.' },
  },
  {
    id: 'detecthcc', name: 'Detect HCC', berth: 'fleet', stack: ['GraphQL'],
    summary: { en: 'Software for the Detect HCC study, built on GraphQL.', mn: 'Detect HCC судалгааны программ. GraphQL ашиглав.' },
  },
  {
    id: 'dobuparking', name: 'Dobu parking', berth: 'fleet', url: 'https://parkopay.vercel.app', stack: ['.NET'],
    summary: {
      en: 'Desktop app that works out parking fees and takes quick payment. Used at Parko Riviera, Gerlug, Tsengeldekh and Active Garden.',
      mn: 'Хялбар, ухаалаг зогсоолын төлбөрийн систем. Parko Riviera, Gerlug, Tsengeldekh, Active garden хотхонуудад ашигладаг.',
    },
  },
  {
    id: 'handyman', name: 'Handyman service', berth: 'fleet', stack: ['Next.js'],
    summary: { en: 'Landing page for a handyman service and its mobile app.', mn: 'Засварын үйлчилгээний вэб сайт ба апп.' },
  },
  {
    id: 'tsogjavkhlan', name: 'Tsogjavkhlan', berth: 'fleet', stack: ['React Native'],
    summary: { en: 'Mobile app with its own web admin.', mn: 'Гар утасны аппликейшн, вэб админы хамт.' },
  },
  {
    id: 'rideshare', name: 'RideShare', berth: 'fleet', stack: ['React Native'],
    summary: { en: 'Ride-sharing app for phones.', mn: 'Хамтдаа зорчих гар утасны аппликейшн.' },
  },
  {
    id: 'medsoft', name: 'Medsoft', berth: 'fleet', url: 'https://bne.medsoft.care/', stack: ['Java Spring', 'Vaadin'],
    summary: { en: 'SaaS product. Worked on version 5.', mn: 'SaaS бүтээгдэхүүн. 5 дахь хувилбар дээр ажилласан.' },
  },
  {
    id: 'hucode', name: 'HU Code', berth: 'fun', url: 'https://tergeltengis.github.io/thehucode/', stack: ['Three.js', 'WebGPU'],
    summary: {
      en: 'A music video you can code. “Yuve Yuve Yu” by The HU freezes three times and hands you the code: dye the deel, command the sky, repaint the horse head of the fiddle. A fan project.',
      mn: 'Кодоор өөрчилдөг дүрст клип. The HU хамтлагийн “Yuve Yuve Yu” гурван удаа зогсож, кодоо танд өгнө: дээлийн өнгийг сольж, тэнгэрийг захирч, морин хуурын толгойг дахин будаарай. Албан ёсны бус фэн төсөл.',
    },
  },
  {
    id: 'ger', name: { en: 'Inside a Mongolian ger', mn: 'Монгол гэр дотор' }, berth: 'fun', url: 'https://tergeltengis.github.io/webgpu/', stack: ['Three.js', 'WebGL'],
    summary: {
      en: 'A walk from the open steppe to the hearth. Each stop explains a part of the ger and its customs. Change the weather and the hour, or fly around freely.',
      mn: 'Тал нутгаас гал голомт хүртэл алхаж үзээрэй. Гэрийн хэсэг бүрийн нэр, ёс заншлыг тайлбарлана. Цаг агаарыг өөрчилж, өдрийг шөнө болгож, чөлөөтэй нисэж ч болно.',
    },
  },
] as const satisfies readonly Project[];

export type ProjectId = (typeof projects)[number]['id'];

export const nameOf = ({ name }: Project, locale: Locale): string => (typeof name === 'string' ? name : name[locale]);
