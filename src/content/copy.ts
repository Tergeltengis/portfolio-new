import type { Locale } from './projects.ts';

export interface Copy {
  readonly title: string;
  readonly description: string;
  readonly name: { readonly full: string; readonly upper: string };
  readonly nav: { readonly label: string; readonly work: string; readonly about: string; readonly contact: string; readonly skip: string };
  readonly otherLocale: { readonly label: string; readonly href: string; readonly lang: Locale };
  readonly hero: { readonly role: string; readonly line: string; readonly cta: string; readonly hint: string; readonly hintTouch: string };
  readonly visit: string;
  readonly builtWith: string;
  readonly fleet: { readonly title: string; readonly intro: string };
  readonly fun: { readonly title: string; readonly intro: string };
  readonly about: { readonly title: string; readonly body: readonly string[] };
  readonly contact: { readonly title: string; readonly line: string; readonly elsewhere: string };
  readonly loading: string;
  readonly drawnWith: string;
  readonly pause: { readonly stop: string; readonly go: string };
}

export const copy: Readonly<Record<Locale, Copy>> = {
  en: {
    title: 'Tergeltengis Bayarsaikhan, full stack developer',
    description: 'Software engineer working in TypeScript across web and mobile. Every project is a 3D object afloat on a moonlit sea.',
    name: { full: 'Tergeltengis Bayarsaikhan', upper: 'TERGELTENGIS' },
    nav: { label: 'Main', work: 'Work', about: 'About', contact: 'Contact', skip: 'Skip to the work' },
    otherLocale: { label: 'Монгол', href: '/mn/', lang: 'mn' },
    hero: {
      role: 'Full stack developer at MOTFOREX',
      line: 'In Mongolian my name is a full moon, тэргэл, over the sea, тэнгис. I build web and mobile products in TypeScript.',
      cta: 'See the work',
      hint: 'Move over the water to wake it. Drag to turn an object.',
      hintTouch: 'Tap a letter. Swipe sideways to turn an object.',
    },
    visit: 'Visit',
    builtWith: 'Built with',
    fleet: { title: 'Also built', intro: 'From parking payments to ride sharing.' },
    fun: { title: 'Just for fun', intro: 'Two small worlds, both about Mongolia.' },
    about: {
      title: 'Engineer, and a teacher of engineers',
      body: [
        'I’m a software engineer with over five years of experience, mostly front end on the MERN stack and mobile apps in TypeScript. I care about products that scale, run fast and stay readable for whoever opens the code next.',
        'I’ve also worked as a lead teacher, mentoring developers and helping them build solid foundations. I’m passionate about sharing what I know.',
      ],
    },
    contact: { title: 'It’s morning. Say hello.', line: 'Write to me, or find me on LinkedIn.', elsewhere: 'Elsewhere' },
    loading: 'Loading the 3D scene',
    drawnWith: 'Drawn live in your browser with',
    pause: { stop: 'Pause the sea', go: 'Let it move' },
  },
  mn: {
    title: 'Баярсайханы Тэргэлтэнгис, Full Stack хөгжүүлэгч',
    description: 'TypeScript ашиглан вэб болон гар утасны бүтээгдэхүүн хийдэг программ хангамжийн инженер. Төсөл бүр нь сарны гэрэлтэй далай дээр хөвөх 3D биет.',
    name: { full: 'Баярсайханы Тэргэлтэнгис', upper: 'ТЭРГЭЛТЭНГИС' },
    nav: { label: 'Үндсэн цэс', work: 'Төслүүд', about: 'Би', contact: 'Холбогдох', skip: 'Төслүүд рүү очих' },
    otherLocale: { label: 'English', href: '/', lang: 'en' },
    hero: {
      role: 'МОТФОРЕКС-ийн Full Stack хөгжүүлэгч',
      line: 'Тэргэл сар, тэнгис далай. Миний нэр ийм утгатай. Би TypeScript ашиглан вэб болон гар утасны бүтээгдэхүүн хийдэг.',
      cta: 'Төслүүдийг үзэх',
      hint: 'Хулганаа усан дээгүүр хөдөлгөөд үзээрэй. Чирвэл биет эргэнэ.',
      hintTouch: 'Үсгэн дээр дараарай. Хажуу тийш шударвал биет эргэнэ.',
    },
    visit: 'Зочлох',
    builtWith: 'Ашигласан технологи',
    fleet: { title: 'Бусад төслүүд', intro: 'Зогсоолын төлбөрөөс хамтын зорчилт хүртэл.' },
    fun: { title: 'Сонирхлоороо хийсэн', intro: 'Монголын тухай хоёр жижиг ертөнц.' },
    about: {
      title: 'Инженер бөгөөд багш',
      body: [
        'Би 5 гаруй жилийн туршлагатай программ хангамжийн инженер. Голчлон MERN стек дээр фронтенд, TypeScript ашиглан гар утасны апп хөгжүүлдэг. Өргөтгөх боломжтой, хурдан, дараагийн хүнд ойлгомжтой код бичихийг эрхэмлэдэг.',
        'Мөн ахлах багшаар ажиллаж, хөгжүүлэгчдэд бат бөх суурь тавихад нь тусалж ирсэн. Мэдлэгээ хуваалцах дуртай.',
      ],
    },
    // \u2060 keeps the suffix on the same line as LinkedIn.
    contact: { title: 'Өглөө боллоо. Сайн уу?', line: 'Надад бичээрэй, эсвэл LinkedIn-\u2060ээс олоорой.', elsewhere: 'Бусад суваг' },
    loading: '3D орчныг ачаалж байна',
    drawnWith: 'Таны хөтөч дээр шууд зурж буй технологи:',
    pause: { stop: 'Далайг зогсоох', go: 'Хөдөлгөөнийг үргэлжлүүлэх' },
  },
};

export const email = 'tergeltengis77@gmail.com';

export const social = [
  { name: 'LinkedIn', href: 'https://www.linkedin.com/in/tergeltengis/' },
  { name: 'GitHub', href: 'https://github.com/Tergeltengis' },
  { name: 'X', href: 'https://x.com/tergeltengis' },
  { name: 'Instagram', href: 'https://www.instagram.com/tergeltengis' },
  { name: 'Threads', href: 'https://www.threads.net/@tergeltengis' },
  { name: 'YouTube', href: 'https://www.youtube.com/channel/UC7KJRuPkMXgJYAleuRrnO8w' },
  { name: 'Facebook', href: 'https://www.facebook.com/tergeltengis.bayrsaihan' },
] as const;
