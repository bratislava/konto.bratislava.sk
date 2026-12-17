import { Typography } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'
import { ReactNode } from 'react'

import { Wrapper } from '../Wrapper'

type ProposedMessage = {
  translationKey: string
  message: string
}

type ErrorMessageRow = {
  translationKey: string
  /** When the message shows up */
  trigger: string
  /** Components which render the message */
  sources?: string[]
  /**
   * Wording proposal for the product manager, `null` means the current wording is fine.
   * A list is used when one key should be split into several keys with their own wording.
   */
  proposed: string | ProposedMessage[] | null
  note?: ReactNode
}

type ErrorMessageSection = {
  title: string
  description: ReactNode
  rows: ErrorMessageRow[]
}

const hookFormRows: ErrorMessageRow[] = [
  {
    translationKey: 'auth.fields.email.required',
    trigger: 'Prázdny e-mail',
    sources: [
      'LoginForm.tsx',
      'RegisterForm.tsx',
      'ForgottenPasswordForm.tsx',
      'EmailChangeForm.tsx',
      'UserProfileDetailsEdit.tsx',
    ],
    proposed: 'Zadajte e-mail.',
  },
  {
    translationKey: 'auth.fields.email.format',
    trigger: 'E-mail nemá platný tvar',
    sources: [
      'LoginForm.tsx',
      'RegisterForm.tsx',
      'ForgottenPasswordForm.tsx',
      'EmailChangeForm.tsx',
      'UserProfileDetailsEdit.tsx',
    ],
    proposed: 'Zadajte e-mail v tvare meno.priezvisko@priklad.sk.',
    note: 'Formuláre mestských služieb majú pre rovnakú chybu iné znenie (useFormErrorTranslations.formats.email – „Zadajte e-mail v správnom formáte.“), znenia by bolo dobré zjednotiť.',
  },
  {
    translationKey: 'auth.fields.password.required',
    trigger: 'Prázdne heslo, v PasswordChangeForm.tsx aj prázdne staré heslo',
    sources: [
      'LoginForm.tsx',
      'RegisterForm.tsx',
      'NewPasswordForm.tsx',
      'EmailChangeForm.tsx',
      'PasswordChangeForm.tsx',
    ],
    proposed: 'Zadajte heslo.',
    note: 'Pole starého hesla má v schéme minLength: 2, takže sa táto správa zobrazí aj pri jednom zadanom znaku.',
  },
  {
    translationKey: 'auth.fields.password.format',
    trigger: 'Heslo nespĺňa požiadavky na dĺžku a znaky',
    sources: ['RegisterForm.tsx', 'NewPasswordForm.tsx', 'PasswordChangeForm.tsx'],
    proposed: 'Heslo musí mať aspoň 8 znakov a obsahovať veľké písmeno, malé písmeno a číslo.',
  },
  {
    translationKey: 'auth.fields.verificationCode.required',
    trigger: 'Prázdny overovací kód',
    sources: ['EmailVerificationForm.tsx', 'NewPasswordForm.tsx'],
    proposed: 'Zadajte overovací kód, ktorý sme vám poslali e-mailom.',
  },
  {
    translationKey: 'auth.fields.verificationCode.format',
    trigger: 'Overovací kód nemá 6 číslic',
    sources: ['EmailVerificationForm.tsx', 'NewPasswordForm.tsx'],
    proposed: 'Overovací kód musí mať 6 číslic.',
    note: 'Súčasné znenie („kód nie je správny“) mýli, nesprávny kód hlási až server v errors.CodeMismatchException.',
  },
  {
    translationKey: 'auth.fields.givenName.required',
    trigger: 'Prázdne meno',
    sources: [
      'RegisterForm.tsx',
      'IdentityVerificationOfPhysicalEntityForm.tsx',
      'UserProfileDetailsEdit.tsx',
    ],
    proposed: 'Zadajte meno.',
  },
  {
    translationKey: 'auth.fields.familyName.required',
    trigger: 'Prázdne priezvisko',
    sources: [
      'RegisterForm.tsx',
      'IdentityVerificationOfPhysicalEntityForm.tsx',
      'UserProfileDetailsEdit.tsx',
    ],
    proposed: 'Zadajte priezvisko.',
  },
  {
    translationKey: 'auth.fields.businessName.required',
    trigger: 'Prázdne obchodné meno pri právnickej osobe a fyzickej osobe – podnikateľovi',
    sources: ['RegisterForm.tsx'],
    proposed: 'Zadajte obchodné meno.',
  },
  {
    translationKey: 'auth.fields.birthNumber.required',
    trigger: 'Prázdne rodné číslo',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: 'Zadajte rodné číslo v tvare 123456/7890.',
  },
  {
    translationKey: 'auth.fields.birthNumber.format',
    trigger: 'Rodné číslo má nesprávnu dĺžku alebo kontrolný súčet',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: 'Zadajte rodné číslo s lomkou v tvare 123456/7890.',
    note: 'Validácia prijme aj deväť číslic bez lomky, správa však lomku vyžaduje.',
  },
  {
    translationKey: 'auth.fields.idCard.required',
    trigger: 'Prázdne číslo dokladu totožnosti',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: 'Zadajte číslo dokladu totožnosti.',
    note: 'Súčasné znenie „Číslo je povinné.“ nepomenúva pole.',
  },
  {
    translationKey: 'auth.fields.idCard.format',
    trigger: 'Číslo dokladu nemá tvar dvoch písmen a šiestich až siedmich číslic',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: 'Zadajte číslo dokladu bez medzier v tvare AB123456.',
  },
  {
    translationKey: 'auth.fields.phoneNumber.format',
    trigger: 'Telefónne číslo nie je v medzinárodnom tvare',
    sources: ['PhoneNumberForm.tsx'],
    proposed: null,
    note: 'Znenie je rovnaké ako useFormErrorTranslations.formats.ba-phone-number. Pole nie je povinné, správa pre prázdne pole neexistuje.',
  },
  {
    translationKey: 'Towing.licensePlateRequired',
    trigger: 'Prázdne evidenčné číslo vozidla',
    sources: ['Towing.tsx'],
    proposed: 'Zadajte evidenčné číslo vozidla bez medzier, napríklad BA123AB.',
  },
]

const rjsfExistingRows: ErrorMessageRow[] = [
  {
    translationKey: 'useFormErrorTranslations.errors.requiredWithFieldLabel',
    trigger: 'Prázdne povinné pole akéhokoľvek typu vo všetkých formulároch mestských služieb',
    sources: [
      'InputWidgetRJSF.tsx',
      'TextAreaWidgetRJSF.tsx',
      'NumberWidgetRJSF.tsx',
      'SelectWidgetRJSF.tsx',
      'RadioGroupWidgetRJSF.tsx',
      'CheckboxWidgetRJSF.tsx',
      'DatePickerWidgetRJSF.tsx',
      'TimePickerWidgetRJSF.tsx',
      'FileUploadWidgetRJSF.tsx',
    ],
    proposed: null,
    note: (
      <>
        Generátor v <code>@konto-shared/forms</code> vyžaduje <code>title</code> pre každé pole,
        RJSF názov poľa do chyby doplní, takže v praxi sa zobrazuje toto znenie a nie generické{' '}
        <code>errors.required</code>. Znenie nerozlišuje typ poľa – „Vyplňte pole“ dostane aj výber
        možnosti alebo nahratie súboru.
      </>
    ),
  },
  {
    translationKey: 'useFormErrorTranslations.errors.required',
    trigger: 'Prázdne povinné pole bez názvu',
    proposed: null,
    note: (
      <>
        Záloha pre pole bez <code>title</code>. Polia z generátora title vždy majú, takže sa v praxi
        nezobrazí.
      </>
    ),
  },
  {
    translationKey: 'useFormErrorTranslations.errors.minLength',
    trigger: 'Text kratší ako minLength',
    sources: ['InputWidgetRJSF.tsx', 'TextAreaWidgetRJSF.tsx'],
    proposed: [
      {
        translationKey: 'useFormErrorTranslations.errors.minLength_one',
        message: 'Zadajte aspoň {{count}} znak.',
      },
      {
        translationKey: 'useFormErrorTranslations.errors.minLength_few',
        message: 'Zadajte aspoň {{count}} znaky.',
      },
      {
        translationKey: 'useFormErrorTranslations.errors.minLength_other',
        message: 'Zadajte aspoň {{count}} znakov.',
      },
    ],
    note: (
      <>
        Žiadna schéma dnes minLength nepoužíva a generátor ho neponúka, takže je správa
        nedosiahnuteľná. Ak sa minLength doplní, slovenčina skloňuje počítaný predmet, preto budú
        potrebné tri tvary a volanie t() s parametrom count z AJV chyby (params.limit) v{' '}
        <code>useFormErrorTranslations.ts</code>.
      </>
    ),
  },
  {
    translationKey: 'useFormErrorTranslations.errors.minItemsWithFieldLabel',
    trigger:
      'Prázdne povinné pole s výberom viacerých možností, s viacerými prílohami alebo s položkami, prípadne primalý počet vybraných možností a položiek',
    sources: [
      'CheckboxGroupWidgetRJSF.tsx',
      'SelectMultipleWidgetRJSF.tsx',
      'FileUploadMultipleWidgetRJSF.tsx',
      'BAArrayFieldTemplate.tsx',
    ],
    proposed: [
      {
        translationKey: 'useFormErrorTranslations.errors.minItemsWithFieldLabel_one',
        message: 'V poli „{{fieldLabel}}“ vyberte aspoň {{count}} možnosť.',
      },
      {
        translationKey: 'useFormErrorTranslations.errors.minItemsWithFieldLabel_few',
        message: 'V poli „{{fieldLabel}}“ vyberte aspoň {{count}} možnosti.',
      },
      {
        translationKey: 'useFormErrorTranslations.errors.minItemsWithFieldLabel_other',
        message: 'V poli „{{fieldLabel}}“ vyberte aspoň {{count}} možností.',
      },
    ],
    note: (
      <>
        Tieto polia dostávajú prázdne pole ako predvolenú hodnotu, takže povinné pole nechané
        prázdne skončí na minItems a nie na required – používateľ preto namiesto „Vyplňte pole“ vidí
        správu o počte položiek. Súčasné znenie nehovorí požadovaný počet, ten je v AJV chybe
        (params.limit). Pre polia položiek (arrayField) navrhujeme vlastné kľúče so znením „Do poľa
        „{'{{'}
        fieldLabel{'}}'}“ pridajte aspoň {'{{'}count{'}}'} položku / položky / položiek.“
      </>
    ),
  },
  {
    translationKey: 'useFormErrorTranslations.errors.minItems',
    trigger: 'Primalý počet vybraných možností alebo pridaných položiek v poli bez názvu',
    proposed: null,
    note: (
      <>
        Záloha pre pole bez <code>title</code>, v praxi sa nezobrazí.
      </>
    ),
  },
  {
    translationKey: 'useFormErrorTranslations.errors.const',
    trigger: 'Odznačené povinné zaškrtnutie, napríklad súhlas – 15 použití v schémach',
    sources: ['CheckboxWidgetRJSF.tsx'],
    proposed: null,
    note: 'Nastane, keď používateľ súhlas označí a znova odznačí – vo formulári vtedy zostane hodnota false. Ak sa poľa nikdy nedotkne, zobrazí sa chyba required.',
  },
  {
    translationKey: 'useFormErrorTranslations.errors.pattern',
    trigger: 'Hodnota nesedí s regulárnym výrazom',
    sources: ['InputWidgetRJSF.tsx', 'TextAreaWidgetRJSF.tsx'],
    proposed: null,
    note: (
      <>
        Generátor pattern neponúka. Jediné použitie je v podmienke priznania k dani z nehnuteľností
        (<code>step6.ts</code>), kde slúži na vetvenie a nie na validáciu poľa, takže sa správa dnes
        nezobrazí. Generické znenie stačí ako záloha, vhodnejšie je znenie na úrovni poľa.
      </>
    ),
  },
  {
    translationKey: 'useFormErrorTranslations.formats.email',
    trigger: 'E-mail nemá platný tvar',
    sources: ['InputWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-iban',
    trigger: 'IBAN nemá platný tvar',
    sources: ['InputWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-phone-number',
    trigger: 'Telefónne číslo nie je v medzinárodnom tvare',
    sources: ['InputWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-slovak-phone-number',
    trigger: 'Slovenské telefónne číslo nemá platný tvar',
    sources: ['InputWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-slovak-zip',
    trigger: 'PSČ nemá platný tvar',
    sources: ['InputWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-ico',
    trigger: 'IČO nemá platný tvar',
    sources: ['InputWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-ico-8-digit-only',
    trigger: 'IČO nemá platný tvar',
    sources: ['InputWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-rodne-cislo',
    trigger: 'Rodné číslo nemá platný tvar alebo kontrolnú číslicu',
    sources: ['InputWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-ratio',
    trigger: 'Spoluvlastnícky podiel nemá platný tvar',
    sources: ['InputWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.date',
    trigger: 'Dátum nemá platný tvar',
    sources: ['DatePickerWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-time',
    trigger: 'Čas nemá platný tvar',
    sources: ['TimePickerWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.ba-file-uuid',
    trigger: 'Neplatný identifikátor nahranej prílohy',
    sources: ['FileUploadWidgetRJSF.tsx', 'FileUploadMultipleWidgetRJSF.tsx'],
    proposed: null,
  },
  {
    translationKey: 'useFormErrorTranslations.formats.unknown',
    trigger: 'Formát bez vlastného kľúča',
    proposed: null,
    note: 'Všetky formáty používané v schémach majú vlastný kľúč, táto správa je len záloha pre nový formát bez prekladu.',
  },
  {
    translationKey: 'useFormErrorTranslations.errors.unknown',
    trigger: 'Chyba bez názvu',
    proposed: null,
  },
]

const rjsfMissingRows: ErrorMessageRow[] = [
  {
    translationKey: 'useFormErrorTranslations.errors.maxItems',
    trigger: 'Prekročený počet vybraných možností alebo pridaných položiek – 3 použitia',
    sources: [
      'CheckboxGroupWidgetRJSF.tsx',
      'SelectMultipleWidgetRJSF.tsx',
      'BAArrayFieldTemplate.tsx',
    ],
    proposed: [
      {
        translationKey: 'useFormErrorTranslations.errors.maxItems_one',
        message: 'Vyberte najviac {{count}} možnosť.',
      },
      {
        translationKey: 'useFormErrorTranslations.errors.maxItems_few',
        message: 'Vyberte najviac {{count}} možnosti.',
      },
      {
        translationKey: 'useFormErrorTranslations.errors.maxItems_other',
        message: 'Vyberte najviac {{count}} možností.',
      },
    ],
  },
  {
    translationKey: 'useFormErrorTranslations.errors.minimum',
    trigger: 'Hodnota pod minimom – 47 použití v službách, z toho 33-krát minimum 0',
    sources: ['NumberWidgetRJSF.tsx'],
    proposed: 'Zadajte číslo {{limit}} alebo väčšie.',
    note: 'Pole dostáva minimum ako minValue a hodnotu samo upraví, chyba nastane len pri importe XML alebo JSON. Pri minimum 0 je vhodnejšie znenie „Zadajte nezáporné číslo.“',
  },
  {
    translationKey: 'useFormErrorTranslations.errors.maximum',
    trigger: 'Hodnota nad maximom – 4 použitia, napríklad rok priznania (2000 – 2099)',
    sources: ['NumberWidgetRJSF.tsx'],
    proposed: 'Zadajte číslo {{limit}} alebo menšie.',
    note: 'Pole dostáva maximum ako maxValue a hodnotu samo upraví, chyba nastane len pri importe XML alebo JSON.',
  },
  {
    translationKey: 'useFormErrorTranslations.errors.multipleOf',
    trigger: 'Hodnota mimo povoleného kroku – 10 použití, všetky s krokom 0,01',
    sources: ['NumberWidgetRJSF.tsx'],
    proposed: 'Zadajte hodnotu s najviac dvoma desatinnými miestami.',
    note: 'Pole hodnotu samo zaokrúhli, chyba nastane len pri importe XML alebo JSON. Keďže všetky použitia majú krok 0,01, navrhujeme znenie priamo pre desatinné miesta namiesto všeobecného násobku.',
  },
  {
    translationKey: 'useFormErrorTranslations.errors.maxLength',
    trigger: 'Text dlhší ako maxLength',
    sources: ['InputWidgetRJSF.tsx', 'TextAreaWidgetRJSF.tsx'],
    proposed: [
      {
        translationKey: 'useFormErrorTranslations.errors.maxLength_one',
        message: 'Zadajte najviac {{count}} znak.',
      },
      {
        translationKey: 'useFormErrorTranslations.errors.maxLength_few',
        message: 'Zadajte najviac {{count}} znaky.',
      },
      {
        translationKey: 'useFormErrorTranslations.errors.maxLength_other',
        message: 'Zadajte najviac {{count}} znakov.',
      },
    ],
    note: 'Žiadna schéma dnes maxLength nepoužíva.',
  },
  {
    translationKey: 'useFormErrorTranslations.errors.uniqueItems',
    trigger: 'Duplicitné vybrané možnosti',
    sources: ['CheckboxGroupWidgetRJSF.tsx', 'SelectMultipleWidgetRJSF.tsx'],
    proposed: 'Odstráňte duplicitné položky.',
    note: 'Duplicitu sa v rozhraní nedá vybrať, chyba nastane len pri importe XML alebo JSON. Pole položiek (arrayField) uniqueItems nenastavuje, takže duplicitné položky nehlási.',
  },
  {
    translationKey: 'useFormErrorTranslations.errors.enum',
    trigger: 'Hodnota mimo zoznamu možností',
    sources: [
      'SelectWidgetRJSF.tsx',
      'RadioGroupWidgetRJSF.tsx',
      'SelectMultipleWidgetRJSF.tsx',
      'CheckboxGroupWidgetRJSF.tsx',
    ],
    proposed: 'Vyberte jednu z možností.',
    note: 'Rozhranie ponúka len platné možnosti, chyba nastane len pri importe XML alebo JSON.',
  },
  {
    translationKey: 'useFormErrorTranslations.errors.type',
    trigger: 'Desatinné číslo v celočíselnom poli',
    sources: ['NumberWidgetRJSF.tsx'],
    proposed: 'Zadajte hodnotu v správnom formáte.',
    note: 'Pole desatinné miesta ani text nedovolí, chyba nastane len pri importe XML alebo JSON.',
  },
]

const uploadErrorRows: ErrorMessageRow[] = [
  {
    translationKey: 'UploadFileCard.errors.largeFile',
    trigger: 'Súbor prekročil maximálnu veľkosť',
    sources: ['UploadFileCard.tsx'],
    proposed: 'Súbor je väčší ako {{maxFileSize}}. Nahrajte menší súbor.',
  },
  {
    translationKey: 'UploadFileCard.errors.invalidFileType',
    trigger: 'Nepodporovaný formát súboru',
    sources: ['UploadFileCard.tsx'],
    proposed:
      'Tento formát súboru nepodporujeme. Nahrajte súbor v jednom z formátov {{supportedFormats}}.',
  },
  {
    translationKey: 'UploadFileCard.errors.scanInfected',
    trigger: 'Antivírová kontrola našla vírus',
    sources: ['UploadFileCard.tsx'],
    proposed: null,
  },
  {
    translationKey: 'UploadFileCard.errors.scanError',
    trigger: 'Antivírová kontrola zlyhala',
    sources: ['UploadFileCard.tsx'],
    proposed: null,
  },
  {
    translationKey: 'UploadFileCard.errors.unknownError',
    trigger: 'Neznáma chyba pri nahrávaní súboru',
    sources: ['UploadFileCard.tsx'],
    proposed: null,
  },
]

const uploadStatusRows: ErrorMessageRow[] = [
  {
    translationKey: 'UploadFileCard.messages.uploadQueued',
    trigger: 'Súbor čaká v poradí na nahratie',
    sources: ['UploadFileCard.tsx'],
    proposed: null,
  },
  {
    translationKey: 'UploadFileCard.messages.uploading',
    trigger: 'Prebieha nahrávanie súboru',
    sources: ['UploadFileCard.tsx'],
    proposed: null,
  },
  {
    translationKey: 'UploadFileCard.messages.waitingForScan',
    trigger: 'Súbor čaká na antivírovú kontrolu',
    sources: ['UploadFileCard.tsx'],
    proposed: null,
  },
  {
    translationKey: 'UploadFileCard.messages.scanning',
    trigger: 'Prebieha antivírová kontrola',
    sources: ['UploadFileCard.tsx'],
    proposed: null,
  },
]

const serverErrorRows: ErrorMessageRow[] = [
  {
    translationKey: 'AccountErrorAlert.errors.NotAuthorizedException',
    trigger: 'Nesprávny e-mail alebo heslo pri prihlásení',
    sources: ['LoginForm.tsx'],
    proposed:
      'E-mail alebo heslo nie je správne. Skontrolujte prihlasovacie údaje alebo si obnovte heslo.',
  },
  {
    translationKey: 'AccountErrorAlert.errors.NotAuthorizedException User is disabled.',
    trigger: 'Konto je deaktivované',
    sources: ['LoginForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.UserNotFoundException',
    trigger: 'Konto so zadaným e-mailom neexistuje',
    sources: ['LoginForm.tsx', 'ForgottenPasswordForm.tsx'],
    proposed: 'Konto s týmto e-mailom neexistuje. Skontrolujte e-mail alebo sa zaregistrujte.',
  },
  {
    translationKey: 'AccountErrorAlert.errors.UserNotConfirmedException',
    trigger: 'E-mail konta nebol overený',
    sources: ['LoginForm.tsx'],
    proposed: 'E-mail ešte nie je overený. Zadajte overovací kód, ktorý sme vám poslali.',
  },
  {
    translationKey: 'AccountErrorAlert.errors.UsernameExistsException',
    trigger: 'Konto so zadaným e-mailom už existuje',
    sources: ['RegisterForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.AliasExistsException',
    trigger: 'Nový e-mail už používa iné konto',
    sources: ['EmailChangeForm.tsx'],
    proposed:
      'E-mail {{email}} už používa iné Bratislavské konto. Zmenu zopakujte s iným e-mailom.',
    note: 'Súčasné znenie je veľmi dlhé a opisuje klikanie v rozhraní.',
  },
  {
    translationKey: 'AccountErrorAlert.errors.IncorrectPasswordException',
    trigger: 'Nesprávne súčasné heslo pri zmene e-mailu, nesprávne staré heslo pri zmene hesla',
    sources: ['EmailChangeForm.tsx', 'PasswordChangeForm.tsx'],
    proposed: null,
    note: (
      <>
        Cognito hlási nesprávne heslo ako NotAuthorizedException, teda rovnako ako nesprávne
        prihlasovacie údaje. <code>zmena-emailu.tsx</code> aj <code>zmena-hesla.tsx</code> si ju
        preto premenúvajú na tento názov, aby používateľ nedostal znenie o prihlásení.
      </>
    ),
  },
  {
    translationKey: 'AccountErrorAlert.errors.InvalidPasswordException',
    trigger: 'Heslo nespĺňa požiadavky na strane servera',
    sources: ['RegisterForm.tsx', 'NewPasswordForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.InvalidParameterException',
    trigger: 'Zadané údaje sú v nesprávnom formáte',
    sources: ['RegisterForm.tsx', 'LoginForm.tsx'],
    proposed: null,
  },
  {
    translationKey:
      'AccountErrorAlert.errors.InvalidParameterException Cannot reset password for the user as there is no registered/verified email or phone_number',
    trigger: 'Obnova hesla pre konto bez overeného e-mailu',
    sources: ['ForgottenPasswordForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.CodeMismatchException',
    trigger: 'Nesprávny overovací kód',
    sources: ['EmailVerificationForm.tsx', 'NewPasswordForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.ExpiredCodeException',
    trigger: 'Overovaciemu kódu vypršala platnosť',
    sources: ['EmailVerificationForm.tsx', 'NewPasswordForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.LimitExceededException',
    trigger: 'Priveľa pokusov o odoslanie overovacieho kódu',
    sources: ['EmailVerificationForm.tsx', 'ForgottenPasswordForm.tsx'],
    proposed: 'Priveľa pokusov. Skúste to znova o niekoľko minút.',
  },
  {
    translationKey: 'AccountErrorAlert.errors.MigrationUserNotFoundException',
    trigger: 'E-mail sa nenachádza medzi minuloročnými platbami dane',
    sources: ['NewPasswordForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.UserLambdaValidationException',
    trigger: 'Neúspešné overenie, že nejde o robota',
    sources: ['RegisterForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.unsuccessful-identity-verification',
    trigger: 'Neúspešné overenie totožnosti',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.BIRTH_NUMBER_AND_IDENTITY_CARD_INCONSISTENCY',
    trigger: 'Rodné číslo a číslo dokladu v registri nepatria tej istej osobe',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: 'Rodné číslo a číslo dokladu sa nezhodujú. Skontrolujte oba údaje.',
    note: 'Tri rôzne dôvody (nezhoda údajov, zosnulá osoba, neplatná požiadavka) majú rovnaké znenie.',
  },
  {
    translationKey: 'AccountErrorAlert.errors.BIRTHNUMBER_IFO_DUPLICITY',
    trigger: 'Osobné údaje už boli použité v inom konte',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.DEAD_PERSON',
    trigger: 'Osoba je v registri evidovaná ako zosnulá',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.Bad Request',
    trigger: 'Neplatná požiadavka na overenie totožnosti',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.RFO_ACCESS_ERROR',
    trigger: 'Register fyzických osôb je nedostupný',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: 'Register je momentálne nedostupný. Skúste to znova neskôr.',
  },
  {
    translationKey: 'AccountErrorAlert.errors.RFO_NOT_RESPONDING',
    trigger: 'Register fyzických osôb neodpovedá',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: 'Register neodpovedá. Skúste to znova neskôr.',
  },
  {
    translationKey: 'AccountErrorAlert.errors.API_ERROR',
    trigger: 'Neúspešné volanie backendu',
    sources: ['IdentityVerificationOfPhysicalEntityForm.tsx'],
    proposed: null,
  },
  {
    translationKey: 'AccountErrorAlert.errors.unknown',
    trigger: 'Chyba bez známeho kódu',
    proposed: null,
  },
]

const sections: ErrorMessageSection[] = [
  {
    title: 'Hook formuláre (prihlásenie, registrácia, profil, odťahy) – chyby polí',
    description: (
      <>
        Validácia beží v <code>useHookForm.ts</code> (react-hook-form + AJV). Povinné pole je v
        schéme zapísané ako minLength: 1, takže správu pre prázdne pole nesie kľúč *_required.
        Znenie je definované pre každé pole samostatne.
      </>
    ),
    rows: hookFormRows,
  },
  {
    title: 'Formuláre mestských služieb (RJSF) – existujúce chyby polí',
    description: (
      <>
        <code>useFormErrorTranslations.ts</code> prekladá chyby podľa názvu AJV chyby, chyby formátu
        podľa samotného formátu. Chyby required a minItems dopĺňajú do znenia názov poľa z jeho{' '}
        <code>title</code> (kľúče *WithFieldLabel), ostatné znenia sú rovnaké pre všetky polia.
        Žiadne znenie nevyužíva parametre chyby (limit, minimum), takže nedokáže povedať konkrétny
        limit. Každý formát používaný v schémach má vlastný kľúč, formát bez kľúča skončí na
        format.unknown a chyba s neznámym názvom na unknown.
      </>
    ),
    rows: rjsfExistingRows,
  },
  {
    title: 'Formuláre mestských služieb (RJSF) – chýbajúce chyby polí',
    description:
      'Tieto chyby v schémach nastávajú, ale preklad neexistuje a pre názvy chýb neexistuje ani záloha – i18next vráti samotný kľúč a používateľ vidí v poli anglický text ako „minimum“ alebo „const“.',
    rows: rjsfMissingRows,
  },
  {
    title: 'Prílohy – chyby polí',
    description: 'Chyby nahrávania súborov v poliach s prílohou vo formulároch mestských služieb.',
    rows: uploadErrorRows,
  },
  {
    title: 'Prílohy – stavy (nie chyby)',
    description: 'Priebehové stavy zobrazené v karte súboru, doplnené pre celkový prehľad.',
    rows: uploadStatusRows,
  },
  {
    title: 'Prihlásenie a overenie totožnosti – chyby zo servera',
    description:
      'Nie sú to chyby polí. Zobrazujú sa ako upozornenie nad formulárom, aj keď väčšina sa vzťahuje na konkrétne pole (heslo, e-mail, overovací kód) a dala by sa presunúť k poľu. Viaceré znenia opisujú klikanie v rozhraní alebo majú rovnaký text pre rôzne dôvody zamietnutia.',
    rows: serverErrorRows,
  },
]

const ErrorMessageTable = ({ rows }: Pick<ErrorMessageSection, 'rows'>) => {
  const { t } = useTranslation()

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse bg-white text-left text-size-p-small">
        <thead>
          <tr className="border-b border-solid border-gray-300">
            <th className="w-1/5 p-2 align-top">Kľúč</th>
            <th className="w-1/4 p-2 align-top">Súčasné znenie</th>
            <th className="w-1/4 p-2 align-top">Navrhované znenie</th>
            <th className="w-1/4 p-2 align-top">Kde a kedy sa zobrazí</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ translationKey, trigger, sources, proposed, note }) => {
            const current = t(translationKey)
            const isMissing = current === translationKey
            // useFormErrorTranslations checks whether the format key exists and falls back to
            // `format.unknown`. Error names other than `format` have no such fallback.
            const fallbackTranslationKey = translationKey.startsWith(
              'useFormErrorTranslations.formats.',
            )
              ? 'useFormErrorTranslations.formats.unknown'
              : null

            return (
              <tr key={translationKey} className="border-b border-solid border-gray-200">
                <td className="p-2 align-top">
                  <code className="break-all">{translationKey}</code>
                </td>
                <td className="p-2 align-top text-error">
                  {isMissing && fallbackTranslationKey && (
                    <>
                      {t(fallbackTranslationKey)}
                      <div className="pt-1 text-gray-500">
                        Preklad kľúča chýba, použije sa záložný{' '}
                        <code>{fallbackTranslationKey}</code>
                      </div>
                    </>
                  )}
                  {isMissing && !fallbackTranslationKey && (
                    <span className="font-bold text-error">
                      Preklad chýba, používateľ vidí <code>{translationKey}</code>
                    </span>
                  )}
                  {!isMissing && current}
                </td>
                <td className="p-2 align-top text-error">
                  {Array.isArray(proposed) ? (
                    <ul className="flex flex-col gap-2">
                      {proposed.map((proposedMessage) => (
                        <li key={proposedMessage.translationKey}>
                          <code className="break-all text-gray-700">
                            {proposedMessage.translationKey}
                          </code>
                          <div>{proposedMessage.message}</div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    (proposed ?? <span className="text-gray-500">Ponechať súčasné znenie</span>)
                  )}
                </td>
                <td className="p-2 align-top">
                  {trigger}
                  {sources && (
                    <div className="flex flex-wrap gap-x-2 pt-1">
                      {sources.map((source) => (
                        <code key={source} className="break-all">
                          {source}
                        </code>
                      ))}
                    </div>
                  )}
                  {note && <div className="pt-1 text-gray-500">{note}</div>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const ErrorMessagesShowCase = () => {
  return (
    <>
      <Wrapper title="Chybové správy vo formulároch" direction="column" noBorder>
        <Typography variant="p-default">
          Prehľad všetkých chybových správ vo formulároch vygeneroval Claude Code z kódu aplikácie a
          z testovania vo formulárovom playgrounde. Stĺpec Navrhované znenie je podklad na diskusiu,
          nie schválený text. Súčasné znenie sa načítava priamo z prekladov, takže tabuľka je vždy
          aktuálna. Aplikácia má dva nezávislé systémy validácie, znenia oboch sú v{' '}
          <code>public/locales/sk/translation.json</code> – chyby formulárov mestských služieb pod
          predponou <code>useFormErrorTranslations.</code>.
        </Typography>
      </Wrapper>

      {sections.map(({ title, description, rows }) => (
        <Wrapper key={title} title={title} direction="column">
          <Typography variant="p-default" className="pb-4">
            {description}
          </Typography>
          <ErrorMessageTable rows={rows} />
        </Wrapper>
      ))}

      <Wrapper title="Chyby na úrovni poľa vo formulároch mestských služieb" direction="column">
        <Typography variant="p-default">
          Formuláre mestských služieb nedokážu mať znenie chyby pre konkrétne pole – správa sa
          vyberá len podľa názvu AJV chyby a pri required a minItems sa do nej dopĺňa názov poľa.
          Znenie ako „Zadajte rodné číslo v tvare 123456/7890.“ preto v týchto formulároch nie je
          možné použiť bez úpravy kódu: generátor polí v <code>@konto-shared/forms</code> by musel
          dostať voliteľné znenia chýb, uložiť ich do schémy a{' '}
          <code>useFormErrorTranslations.ts</code> by ich hľadal podľa cesty k poľu ešte pred
          záložným prekladom podľa názvu chyby.
        </Typography>
      </Wrapper>

      <Wrapper title="Pravidlá pre znenie chybovej správy" direction="column">
        <Typography variant="p-default">
          Text sa vypisuje presne tak, ako je uložený v prekladoch. Každé znenie preto musí začínať
          veľkým písmenom a končiť bodkou, prípadne tromi bodkami, ak veta pokračuje príkladom ako
          +421… Ak správa obsahuje počet, potrebuje tri tvary (<code>_one</code>, <code>_few</code>,{' '}
          <code>_other</code>) a volanie <code>t()</code> s parametrom <code>count</code>, pretože
          slovenčina počítaný predmet skloňuje – „1 znak“, „2 znaky“, „5 znakov“.
        </Typography>
      </Wrapper>
    </>
  )
}

export default ErrorMessagesShowCase
