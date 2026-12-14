import type { Schema, Struct } from '@strapi/strapi'

export interface BlocksChecklist extends Struct.ComponentSchema {
  collectionName: 'components_blocks_checklists'
  info: {
    displayName: 'Checklist'
  }
  attributes: {
    checklistItems: Schema.Attribute.Component<'blocks.checklist-item', true>
    description: Schema.Attribute.RichText
    title: Schema.Attribute.String
  }
}

export interface BlocksChecklistItem extends Struct.ComponentSchema {
  collectionName: 'components_blocks_checklist_items'
  info: {
    displayName: 'Checklist item'
  }
  attributes: {
    content: Schema.Attribute.RichText
    title: Schema.Attribute.String
  }
}

export interface BlocksCommonLink extends Struct.ComponentSchema {
  collectionName: 'components_blocks_common_links'
  info: {
    displayName: 'Common link'
  }
  attributes: {
    label: Schema.Attribute.String
    municipalService: Schema.Attribute.Relation<
      'oneToOne',
      'api::municipal-service.municipal-service'
    >
    url: Schema.Attribute.String
  }
}

export interface BlocksContactCard extends Struct.ComponentSchema {
  collectionName: 'components_blocks_contact_cards'
  info: {
    description: ''
    displayName: 'Contact card'
  }
  attributes: {
    overrideLabel: Schema.Attribute.String
    value: Schema.Attribute.Text & Schema.Attribute.Required
  }
}

export interface BlocksContactDirectionsCard extends Struct.ComponentSchema {
  collectionName: 'components_blocks_contact_directions_cards'
  info: {
    displayName: 'Contact directions card'
  }
  attributes: {
    address: Schema.Attribute.String & Schema.Attribute.Required
    barrierFreeInfo: Schema.Attribute.Text
    iframeUrl: Schema.Attribute.Text
    overrideLabel: Schema.Attribute.String
    parkingInfo: Schema.Attribute.Text
    publicTransportInfo: Schema.Attribute.Text
  }
}

export interface BlocksContactPersonCard extends Struct.ComponentSchema {
  collectionName: 'components_blocks_contact_person_cards'
  info: {
    displayName: 'Contact person card'
  }
  attributes: {
    email: Schema.Attribute.Email
    phone: Schema.Attribute.String
    subtext: Schema.Attribute.String
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface BlocksExternalDocument extends Struct.ComponentSchema {
  collectionName: 'components_blocks_external_documents'
  info: {
    displayName: 'External Document'
  }
  attributes: {
    title: Schema.Attribute.String
    url: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface BlocksFooterColumn extends Struct.ComponentSchema {
  collectionName: 'components_blocks_footer_columns'
  info: {
    displayName: 'Footer Column'
  }
  attributes: {
    links: Schema.Attribute.Component<'blocks.common-link', true>
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface BlocksFormLandingPage extends Struct.ComponentSchema {
  collectionName: 'components_blocks_form_landing_pages'
  info: {
    description: ''
    displayName: 'Form landing page'
  }
  attributes: {
    formCta: Schema.Attribute.Component<'blocks.form-landing-page-form-cta', false>
    linkCtas: Schema.Attribute.Component<'blocks.form-landing-page-link-cta', true>
    text: Schema.Attribute.RichText
  }
}

export interface BlocksFormLandingPageFormCta extends Struct.ComponentSchema {
  collectionName: 'components_blocks_form_landing_page_form_ctas'
  info: {
    displayName: 'Form landing page form CTA'
  }
  attributes: {
    buttonLabel: Schema.Attribute.String & Schema.Attribute.Required
    text: Schema.Attribute.Text
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface BlocksFormLandingPageLinkCta extends Struct.ComponentSchema {
  collectionName: 'components_blocks_form_landing_page_link_ctas'
  info: {
    displayName: 'Form landing page link CTA'
  }
  attributes: {
    buttonLabel: Schema.Attribute.String & Schema.Attribute.Required
    text: Schema.Attribute.Text
    title: Schema.Attribute.String & Schema.Attribute.Required
    url: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface BlocksFormSentPage extends Struct.ComponentSchema {
  collectionName: 'components_blocks_form_sent_pages'
  info: {
    displayName: 'formSentPage'
  }
  attributes: {
    alert: Schema.Attribute.Component<'blocks.form-sent-page-alert', false>
    content: Schema.Attribute.RichText
    feedbackLink: Schema.Attribute.String
    isContentCentered: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
  }
}

export interface BlocksFormSentPageAlert extends Struct.ComponentSchema {
  collectionName: 'components_blocks_form_sent_page_alerts'
  info: {
    displayName: 'formSentPageAlert'
  }
  attributes: {
    content: Schema.Attribute.RichText
    title: Schema.Attribute.String
  }
}

export interface BlocksHelpCategory extends Struct.ComponentSchema {
  collectionName: 'components_blocks_help_categories'
  info: {
    description: ''
    displayName: 'Help category'
  }
  attributes: {
    items: Schema.Attribute.Component<'blocks.help-item', true> & Schema.Attribute.Required
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface BlocksHelpItem extends Struct.ComponentSchema {
  collectionName: 'components_blocks_help_items'
  info: {
    displayName: 'Help item'
  }
  attributes: {
    content: Schema.Attribute.RichText & Schema.Attribute.Required
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface BlocksMunicipalServiceCard extends Struct.ComponentSchema {
  collectionName: 'components_blocks_municipal_service_cards'
  info: {
    displayName: 'municipalServiceCard'
  }
  attributes: {
    color: Schema.Attribute.Enumeration<
      [
        'main',
        'transport',
        'environment',
        'social',
        'education',
        'culture',
        'marianum',
        'olo',
        'tsb',
      ]
    > &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'main'>
    linkLabel: Schema.Attribute.String & Schema.Attribute.Required
    overrideTitle: Schema.Attribute.String
    pictogram: Schema.Attribute.Enumeration<
      [
        'administration',
        'public-space-occupation',
        'taxes',
        'cultural-organizations',
        'events-support',
        'library',
        'zoo',
        'kids-teenagers',
        'swimming-pool',
        'community-gardens',
        'connector',
        'front-gardens',
        'greenery',
        'lamp',
        'spatial-planning',
        'waste',
        'security',
        'marianum',
        'mosquito',
        'christmas-tree',
        'housing',
        'transport',
        'excavations',
        'management-communications',
        'parking',
        'towing',
        'scooter',
      ]
    > &
      Schema.Attribute.Required
    text: Schema.Attribute.Text & Schema.Attribute.Required
  }
}

export interface BlocksMunicipalServiceLink extends Struct.ComponentSchema {
  collectionName: 'components_blocks_municipal_service_links'
  info: {
    displayName: 'municipalServiceLink'
  }
  attributes: {
    label: Schema.Attribute.String
    url: Schema.Attribute.String
  }
}

export interface BlocksPinnedMunicipalService extends Struct.ComponentSchema {
  collectionName: 'components_blocks_pinned_municipal_services'
  info: {
    description: ''
    displayName: 'Pinned municipal service'
  }
  attributes: {
    highlightText: Schema.Attribute.String
    highlightVariant: Schema.Attribute.Enumeration<['default', 'warning', 'success', 'error']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'default'>
    service: Schema.Attribute.Relation<'oneToOne', 'api::municipal-service.municipal-service'>
  }
}

export interface BlocksQuestion extends Struct.ComponentSchema {
  collectionName: 'components_blocks_questions'
  info: {
    displayName: 'Question'
  }
  attributes: {
    content: Schema.Attribute.RichText & Schema.Attribute.Required
    title: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface GeneralAlert extends Struct.ComponentSchema {
  collectionName: 'components_general_alerts'
  info: {
    description: ''
    displayName: 'Alert'
  }
  attributes: {
    content: Schema.Attribute.RichText & Schema.Attribute.Required
    dateFrom: Schema.Attribute.DateTime
    dateTo: Schema.Attribute.DateTime
  }
}

export interface MunicipalChargeDeliveryMethod extends Struct.ComponentSchema {
  collectionName: 'components_municipal_charge_delivery_methods'
  info: {
    displayName: 'deliveryMethod'
  }
  attributes: {
    consentText: Schema.Attribute.RichText & Schema.Attribute.Required
    deliveryMethodChangePendingAlert: Schema.Attribute.Component<
      'municipal-charge.delivery-method-change-pending-alert',
      false
    >
  }
}

export interface MunicipalChargeDeliveryMethodChangePendingAlert extends Struct.ComponentSchema {
  collectionName: 'components_municipal_charge_delivery_method_change_pending_alerts'
  info: {
    displayName: 'deliveryMethodChangePendingAlert'
  }
  attributes: {
    content: Schema.Attribute.RichText
    title: Schema.Attribute.String
  }
}

export interface MunicipalChargeMunicipalChargeIdentifier extends Struct.ComponentSchema {
  collectionName: 'components_municipal_charge_municipal_charge_identifiers'
  info: {
    displayName: 'municipalChargeIdentifier'
  }
  attributes: {
    dzn: Schema.Attribute.Relation<'oneToOne', 'api::municipal-charge.municipal-charge'>
    ko: Schema.Attribute.Relation<'oneToOne', 'api::municipal-charge.municipal-charge'>
  }
}

export interface SectionsContacts extends Struct.ComponentSchema {
  collectionName: 'components_sections_contacts'
  info: {
    description: ''
    displayName: 'Kontakty'
  }
  attributes: {
    addressContacts: Schema.Attribute.Component<'blocks.contact-card', true>
    bankConnectionContacts: Schema.Attribute.Component<'blocks.contact-card', true>
    billingInfoContacts: Schema.Attribute.Component<'blocks.contact-card', true>
    description: Schema.Attribute.RichText
    directionsContact: Schema.Attribute.Component<'blocks.contact-directions-card', false>
    emailContacts: Schema.Attribute.Component<'blocks.contact-card', true>
    openingHoursContacts: Schema.Attribute.Component<'blocks.contact-card', true>
    personContacts: Schema.Attribute.Component<'blocks.contact-person-card', true>
    phoneContacts: Schema.Attribute.Component<'blocks.contact-card', true>
    postalAddressContacts: Schema.Attribute.Component<'blocks.contact-card', true>
    title: Schema.Attribute.String
    titleLevel: Schema.Attribute.Enumeration<['h2', 'h3']> & Schema.Attribute.DefaultTo<'h2'>
    webContacts: Schema.Attribute.Component<'blocks.contact-card', true>
  }
}

export interface SectionsDocuments extends Struct.ComponentSchema {
  collectionName: 'components_sections_documents'
  info: {
    displayName: 'Dokumenty'
  }
  attributes: {
    allowCollapsingDocuments: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    externalDocuments: Schema.Attribute.Component<'blocks.external-document', true>
    text: Schema.Attribute.Text
    title: Schema.Attribute.String
  }
}

export interface SectionsFaq extends Struct.ComponentSchema {
  collectionName: 'components_sections_faqs'
  info: {
    displayName: 'FAQ'
  }
  attributes: {
    questions: Schema.Attribute.Component<'blocks.question', true> &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    title: Schema.Attribute.String
  }
}

export interface SectionsRichtext extends Struct.ComponentSchema {
  collectionName: 'components_sections_richtexts'
  info: {
    displayName: 'Richtext'
  }
  attributes: {
    content: Schema.Attribute.RichText
  }
}

export interface SectionsStepper extends Struct.ComponentSchema {
  collectionName: 'components_sections_steppers'
  info: {
    displayName: 'Stepper'
  }
  attributes: {
    checklists: Schema.Attribute.Component<'blocks.checklist', true>
    description: Schema.Attribute.RichText
    title: Schema.Attribute.String
  }
}

export interface SectionsTowing extends Struct.ComponentSchema {
  collectionName: 'components_sections_towings'
  info: {
    displayName: 'Od\u0165ahy'
  }
  attributes: {
    text: Schema.Attribute.Text
    title: Schema.Attribute.String
  }
}

declare module '@strapi/strapi' {
  export namespace Public {
    export interface ComponentSchemas {
      'blocks.checklist': BlocksChecklist
      'blocks.checklist-item': BlocksChecklistItem
      'blocks.common-link': BlocksCommonLink
      'blocks.contact-card': BlocksContactCard
      'blocks.contact-directions-card': BlocksContactDirectionsCard
      'blocks.contact-person-card': BlocksContactPersonCard
      'blocks.external-document': BlocksExternalDocument
      'blocks.footer-column': BlocksFooterColumn
      'blocks.form-landing-page': BlocksFormLandingPage
      'blocks.form-landing-page-form-cta': BlocksFormLandingPageFormCta
      'blocks.form-landing-page-link-cta': BlocksFormLandingPageLinkCta
      'blocks.form-sent-page': BlocksFormSentPage
      'blocks.form-sent-page-alert': BlocksFormSentPageAlert
      'blocks.help-category': BlocksHelpCategory
      'blocks.help-item': BlocksHelpItem
      'blocks.municipal-service-card': BlocksMunicipalServiceCard
      'blocks.municipal-service-link': BlocksMunicipalServiceLink
      'blocks.pinned-municipal-service': BlocksPinnedMunicipalService
      'blocks.question': BlocksQuestion
      'general.alert': GeneralAlert
      'municipal-charge.delivery-method': MunicipalChargeDeliveryMethod
      'municipal-charge.delivery-method-change-pending-alert': MunicipalChargeDeliveryMethodChangePendingAlert
      'municipal-charge.municipal-charge-identifier': MunicipalChargeMunicipalChargeIdentifier
      'sections.contacts': SectionsContacts
      'sections.documents': SectionsDocuments
      'sections.faq': SectionsFaq
      'sections.richtext': SectionsRichtext
      'sections.stepper': SectionsStepper
      'sections.towing': SectionsTowing
    }
  }
}
