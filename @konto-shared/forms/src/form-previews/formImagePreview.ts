/**
 * Images which show where to find the value a field asks for, grouped by the form slug. The images and
 * their descriptions live in `next`, which has to provide one for every name listed here.
 */
const formImagePreviewNames = {
  'priznanie-k-dani-z-nehnutelnosti': [
    'pozemky-list-vlastnictva',
    'pozemky-podiel-priestoru',
    'pozemky-spoluvlastnicky-podiel',
    'pozemky-nezdanovany-pozemok',
    'pozemky-cislo-parcely',
    'pozemky-druh-pozemku',
    'pozemky-celkova-vymera',
    'jednoucelova-stavba-list-vlastnictva',
    'jednoucelova-stavba-cislo-parcely',
    'jednoucelova-stavba-spoluvlastnicky-podiel',
    'jednoucelova-stavba-celkova-zastavana-plocha',
    'viacucelova-stavba-list-vlastnictva',
    'viacucelova-stavba-cislo-parcely',
    'viacucelova-stavba-celkova-vymera',
    'viacucelova-stavba-podiel-priestoru',
    'viacucelova-stavba-spoluvlastnicky-podiel',
    'bytovy-dom-list-vlastnictva',
    'byt-cislo-parcely',
    'byt-podiel-priestoru',
    'byt-spoluvlastnicky-podiel',
    'nebytovy-priestor-cislo',
    'nebytovy-priestor-podiel-priestoru',
    'nebytovy-priestor-spoluvlastnicky-podiel',
  ],
} as const

type Names = typeof formImagePreviewNames

/** `<form slug>/<image>` */
export type FormImagePreviewName = {
  [Form in keyof Names]: `${Form}/${Names[Form][number]}`
}[keyof Names]

/**
 * Markdown directive rendered as a button which opens the image. Works only in Markdown rendered
 * by `FormMarkdown` in `next`.
 */
export const formImagePreview = (name: FormImagePreviewName, label = 'Zobraziť ukážku') =>
  `:form-image-preview[${label}]{preview="${name}"}`
