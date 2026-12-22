import { input } from '../../generator/functions/input'
import { number } from '../../generator/functions/number'
import { select } from '../../generator/functions/select'
import { createStringItems } from '../../generator/helpers'
import { object } from '../../generator/object'
import { pravnyVztahSpoluvlastnictvo } from './pravnyVztahSpoluvlastnictvo'
import { StepEnum } from './stepEnum'
import { formImagePreview } from '../../form-previews/formImagePreview'

export const stavbyBase = (step: StepEnum) => [
  input(
    'cisloListuVlastnictva',
    { type: 'text', title: 'Číslo listu vlastníctva' },
    { size: 'medium', placeholder: 'Napr. 4567' },
  ),
  object('riadok1', {}, [
    input(
      'ulicaACisloDomu',
      { type: 'text', title: 'Ulica a číslo domu', required: true },
      { selfColumn: '3/4' },
    ),
    number(
      'supisneCislo',
      { title: 'Súpisné číslo', required: true, type: 'integer', minimum: 1 },
      { selfColumn: '1/4', formatOptions: { useGrouping: false } },
    ),
  ]),
  object('riadok2', {}, [
    select(
      'kataster',
      {
        title: 'Názov katastrálneho územia',
        required: true,
        items: createStringItems(
          [
            'Čunovo',
            'Devín',
            'Devínska Nová Ves',
            'Dúbravka',
            'Jarovce',
            'Karlova Ves',
            'Lamač',
            'Nivy',
            'Nové Mesto',
            'Petržalka',
            'Podunajské Biskupice',
            'Rača',
            'Rusovce',
            'Ružinov',
            'Staré Mesto',
            'Trnávka',
            'Vajnory',
            'Vinohrady',
            'Vrakuňa',
            'Záhorská Bystrica',
          ],
          false,
        ),
      },
      { selfColumn: '2/4' },
    ),
    input(
      'cisloParcely',
      { type: 'text', title: 'Číslo parcely', required: true },
      {
        selfColumn: '2/4',
        placeholder: 'Napr. 7986/1',
        helptextFooter: {
          [StepEnum.DanZPozemkov]: `Zadávajte číslo s lomítkom. Nachádza sa na LV ako parcelné číslo. ${formImagePreview('priznanie-k-dani-z-nehnutelnosti/pozemky-cislo-parcely')}`,
          [StepEnum.DanZoStaviebJedencel]: `Zadávajte číslo s lomítkom. Nachádza sa na LV ako parcelné číslo. ${formImagePreview('priznanie-k-dani-z-nehnutelnosti/jednoucelova-stavba-cislo-parcely')}`,
          [StepEnum.DanZoStaviebViacereUcely]: `Zadávajte číslo s lomítkom. Nachádza sa na LV ako parcelné číslo. ${formImagePreview('priznanie-k-dani-z-nehnutelnosti/viacucelova-stavba-cislo-parcely')}`,
          [StepEnum.DanZBytovANebytovychPriestorov]: `Zadávajte číslo s lomítkom. Nachádza sa na LV ako parcelné číslo. Ak dom stojí na viacerých parcelách, uveďte prvú z nich. ${formImagePreview('priznanie-k-dani-z-nehnutelnosti/byt-cislo-parcely')}`,
        }[step],
        helptextFooterMarkdown: true,
      },
    ),
  ]),
  ...pravnyVztahSpoluvlastnictvo(step),
]
