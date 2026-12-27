export type FormImagePreview = {
  /** What the preview shows, completes the label of the button and names the dialog. */
  title: string
  /** Tells in words what a sighted person sees at first glance, e.g. where the value is. */
  description: string
  /** Literal imports, so the build fails when a file is missing. */
  loadSvg: () => Promise<{ default: string }>
  /** Styles the image needs, e.g. its font. */
  loadCss: () => Promise<{ default: string }>
}

const defineForm = <Image extends string>(images: Record<Image, FormImagePreview>) => images

/** Images which show where to find the value a field asks for, grouped by the form slug. */
const formImagePreviews = {
  'priznanie-k-dani-z-nehnutelnosti': defineForm({
    'pozemky-list-vlastnictva': {
      title: 'list vlastníctva k pozemkom',
      description:
        'Pozemky nájdete v časti A: Majetková podstata, pod nadpisom Parcely registra „C" evidované na katastrálnej mape. Zvýraznená je celá tabuľka s parcelami.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/pozemky-list-vlastnictva.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'pozemky-podiel-priestoru': {
      title: 'podiel priestoru na spoločných častiach a zariadeniach domu',
      description:
        'Podiel priestoru nájdete v časti B, v tabuľke Byty, v poslednom stĺpci vedľa údajov o vchode, poschodí a čísle bytu. V ukážke je to zlomok 5847/80041.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/pozemky-podiel-priestoru.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'pozemky-spoluvlastnicky-podiel': {
      title: 'spoluvlastnícky podiel k pozemku',
      description:
        'Spoluvlastnícky podiel nájdete v časti B, v poslednom stĺpci vedľa mena vlastníka. V ukážke je to zlomok 1/1.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/pozemky-spoluvlastnicky-podiel.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'pozemky-nezdanovany-pozemok': {
      title: 'pozemok pod stavbou, ktorý sa nezdaňuje',
      description:
        'Pozemok pod stavbou spoznáte v časti A podľa stĺpca Spôsob využívania pozemku. V ukážke má parcela 11352/2 kód 15, ktorý podľa legendy znamená pozemok, na ktorom je postavená bytová budova označená súpisným číslom.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/pozemky-nezdanovany-pozemok.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'pozemky-cislo-parcely': {
      title: 'číslo parcely pozemku',
      description:
        'Číslo parcely nájdete v časti A, v tabuľke parciel v prvom stĺpci Parcelné číslo. V ukážke je to 11352/3.',
      loadSvg: () => import('./images/priznanie-k-dani-z-nehnutelnosti/pozemky-cislo-parcely.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'pozemky-druh-pozemku': {
      title: 'druh pozemku',
      description:
        'Druh pozemku nájdete v časti A, v tabuľke parciel v treťom stĺpci Druh pozemku. V ukážke je to pri parcele 11352/3 Ostatná plocha.',
      loadSvg: () => import('./images/priznanie-k-dani-z-nehnutelnosti/pozemky-druh-pozemku.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'pozemky-celkova-vymera': {
      title: 'celková výmera pozemku',
      description:
        'Výmeru pozemku nájdete v časti A, v tabuľke parciel v druhom stĺpci Výmera v m². V ukážke má parcela 11352/3 výmeru 26 m².',
      loadSvg: () => import('./images/priznanie-k-dani-z-nehnutelnosti/pozemky-celkova-vymera.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'jednoucelova-stavba-list-vlastnictva': {
      title: 'list vlastníctva k jednoúčelovej stavbe',
      description:
        'Stavbu nájdete v časti A: Majetková podstata, pod nadpisom Stavby. Zvýraznená je celá tabuľka so stavbami.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/jednoucelova-stavba-list-vlastnictva.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'jednoucelova-stavba-cislo-parcely': {
      title: 'číslo parcely, na ktorej stojí stavba',
      description:
        'Číslo parcely nájdete v časti A, v tabuľke Stavby v druhom stĺpci Na pozemku parcelné číslo. V ukážke je to 1808/552.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/jednoucelova-stavba-cislo-parcely.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'jednoucelova-stavba-spoluvlastnicky-podiel': {
      title: 'spoluvlastnícky podiel k jednoúčelovej stavbe',
      description:
        'Spoluvlastnícky podiel nájdete v časti B, v tabuľke Vlastník v poslednom stĺpci vedľa mena vlastníka. V ukážke je to zlomok 1/1.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/jednoucelova-stavba-spoluvlastnicky-podiel.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'jednoucelova-stavba-celkova-zastavana-plocha': {
      title: 'celková zastavaná plocha stavby',
      description:
        'Zastavanú plochu nájdete v časti A, v tabuľke parciel v stĺpci Výmera v m² pri parcele s druhom pozemku Zastavaná plocha a nádvorie. V ukážke je to pri parcele 1808/552 výmera 186 m².',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/jednoucelova-stavba-celkova-zastavana-plocha.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'viacucelova-stavba-list-vlastnictva': {
      title: 'listy vlastníctva k viacúčelovým stavbám',
      description:
        'Potrebujete dva listy vlastníctva. Prvý je k pozemkom, na ktorých stojí stavba: v tabuľke Parcely registra „C" evidované na katastrálnej mape je zvýraznený spôsob využívania 16, čo je pozemok s nebytovou budovou. Druhý je k samotnej stavbe alebo jej časti: v tabuľke Stavby je zvýraznený druh stavby 15, čo je administratívna budova, a nadpis Byty v časti B.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/viacucelova-stavba-list-vlastnictva.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'viacucelova-stavba-cislo-parcely': {
      title: 'číslo parcely, na ktorej stojí viacúčelová stavba',
      description:
        'Číslo parcely nájdete v časti A, v tabuľke Stavby v druhom stĺpci Na pozemku parcelné číslo. V ukážke je to 7968/2.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/viacucelova-stavba-cislo-parcely.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'viacucelova-stavba-celkova-vymera': {
      title: 'celková výmera zastavanej plochy viacúčelovej stavby',
      description:
        'Výmeru nájdete v časti A, v tabuľke Parcely registra „C" evidované na katastrálnej mape, pri parcele so spôsobom využívania 16, čo je podľa legendy pozemok s nebytovou budovou. V ukážke má parcela 7968/2 výmeru 642 m².',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/viacucelova-stavba-celkova-vymera.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'viacucelova-stavba-podiel-priestoru': {
      title: 'podiel priestoru vo viacúčelovej stavbe na jej spoločných častiach a zariadeniach',
      description:
        'Podiel priestoru nájdete v časti B, v tabuľke Byty, v poslednom stĺpci vedľa údajov o vchode, poschodí a čísle bytu. V ukážke je to zlomok 4827/624441.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/viacucelova-stavba-podiel-priestoru.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'viacucelova-stavba-spoluvlastnicky-podiel': {
      title: 'spoluvlastnícky podiel k viacúčelovej stavbe',
      description:
        'Spoluvlastnícky podiel nájdete v časti B, v poslednom stĺpci vedľa mena vlastníka. V ukážke je to zlomok 1/1.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/viacucelova-stavba-spoluvlastnicky-podiel.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'bytovy-dom-list-vlastnictva': {
      title: 'list vlastníctva k bytovému domu',
      description:
        'Byt nájdete na druhej strane listu vlastníctva v časti B: Vlastníci a iné oprávnené osoby z práva k nehnuteľnosti, pod nadpisom Byty. Zvýraznená je celá tabuľka s údajmi o byte a jeho vlastníkovi.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/bytovy-dom-list-vlastnictva.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'byt-cislo-parcely': {
      title: 'číslo parcely, na ktorej stojí bytový dom',
      description:
        'Číslo parcely nájdete v časti A, v tabuľke parciel v prvom stĺpci Parcelné číslo. V ukážke je to prvá z parciel, 11352/2.',
      loadSvg: () => import('./images/priznanie-k-dani-z-nehnutelnosti/byt-cislo-parcely.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'byt-podiel-priestoru': {
      title: 'podiel bytu na spoločných častiach a zariadeniach domu',
      description:
        'Podiel priestoru nájdete v časti B, v tabuľke Byty, v poslednom stĺpci vedľa údajov o vchode, poschodí a čísle bytu. V ukážke je to zlomok 5847/80041.',
      loadSvg: () => import('./images/priznanie-k-dani-z-nehnutelnosti/byt-podiel-priestoru.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'byt-spoluvlastnicky-podiel': {
      title: 'spoluvlastnícky podiel k bytu',
      description:
        'Spoluvlastnícky podiel nájdete v časti B, v poslednom stĺpci vedľa mena vlastníka bytu. V ukážke je to zlomok 1/1.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/byt-spoluvlastnicky-podiel.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'nebytovy-priestor-cislo': {
      title: 'číslo nebytového priestoru',
      description:
        'Číslo nebytového priestoru nájdete v časti B, v tabuľke Nebytové priestory v treťom stĺpci Číslo nebytového priestoru. V ukážke je to 103P.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/nebytovy-priestor-cislo.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'nebytovy-priestor-podiel-priestoru': {
      title: 'podiel nebytového priestoru na spoločných častiach a zariadeniach domu',
      description:
        'Podiel priestoru nájdete v časti B, v tabuľke Nebytové priestory, v poslednom stĺpci vedľa údajov o vchode, poschodí a čísle priestoru. V ukážke je to zlomok 1688/760589.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/nebytovy-priestor-podiel-priestoru.svg'),
      loadCss: () => import('./documentFontCss'),
    },
    'nebytovy-priestor-spoluvlastnicky-podiel': {
      title: 'spoluvlastnícky podiel k nebytovému priestoru',
      description:
        'Spoluvlastnícky podiel nájdete v časti B, v poslednom stĺpci vedľa mena vlastníka nebytového priestoru. V ukážke je to zlomok 1/1.',
      loadSvg: () =>
        import('./images/priznanie-k-dani-z-nehnutelnosti/nebytovy-priestor-spoluvlastnicky-podiel.svg'),
      loadCss: () => import('./documentFontCss'),
    },
  }),
}

type FormImagePreviews = typeof formImagePreviews

/** `<form slug>/<image>` */
export type FormImagePreviewName = {
  [Form in keyof FormImagePreviews]: `${Form}/${keyof FormImagePreviews[Form] & string}`
}[keyof FormImagePreviews]

export const getFormImagePreview = (name: string): FormImagePreview => {
  const [form, image] = name.split('/')
  const forms: Record<string, Record<string, FormImagePreview> | undefined> = formImagePreviews
  const preview = forms[form]?.[image]
  if (!preview) {
    throw new Error(`Form image preview "${name}" doesn't exist.`)
  }

  return preview
}
