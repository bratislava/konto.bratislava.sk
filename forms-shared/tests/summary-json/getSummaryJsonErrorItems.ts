import { GenericObjectType, RJSFSchema, RJSFValidationError, unsetByPath } from '@rjsf/utils'
import isPlainObject from 'lodash/isPlainObject'
import mapValues from 'lodash/mapValues'
import uniqBy from 'lodash/uniqBy'
import { describe, expect, test } from 'vitest'

import { getFormDefinitionBySlug } from '../../src/definitions/getFormDefinitionBySlug'
import { getExampleFormPairs } from '../../src/example-forms/getExampleFormPairs'
import { baGetDefaultFormStateStable } from '../../src/form-utils/defaultFormState'
import { getSummaryJson } from '../../src/summary-json/getSummaryJson'
import {
  getSummaryJsonErrorItems,
  SummaryJsonErrorItem,
} from '../../src/summary-json/getSummaryJsonErrorItems'
import { SummaryJsonType } from '../../src/summary-json/summaryJsonTypes'
import { testValidatorRegistry } from '../../test-utils/validatorRegistry'

const getSchema = (slug: string) => {
  const formDefinition = getFormDefinitionBySlug(slug)
  if (!formDefinition) {
    throw new Error(`Form definition "${slug}" not found`)
  }

  return formDefinition.schema
}

/** The data with the defaults the form fills in. */
const withDefaults = (schema: RJSFSchema, formData: GenericObjectType) =>
  baGetDefaultFormStateStable(schema, formData, testValidatorRegistry)

/** Validates the data as the form does on submit. */
const validate = (schema: RJSFSchema, formData: GenericObjectType) =>
  testValidatorRegistry.getValidator(schema).validateFormData(formData, schema)

const getSteps = (schema: RJSFSchema, formData: GenericObjectType, stepId?: string) =>
  getSummaryJson({ schema, formData, validatorRegistry: testValidatorRegistry }).steps.filter(
    (step) => stepId === undefined || step.id === stepId,
  )

const getLabel = ({ node }: SummaryJsonErrorItem) =>
  node.type === SummaryJsonType.Field ? node.label : node.title

const describeItems = (items: SummaryJsonErrorItem[]) =>
  items.map((item) => ({
    id: item.node.id,
    arrayItemTitles: item.arrayItemTitles,
    label: getLabel(item),
    error: item.error.name,
  }))

/** The errors the items leave out, i.e. of anything the form doesn't display a field or an array for. */
const getLeftOutErrors = (errors: RJSFValidationError[], items: SummaryJsonErrorItem[]) =>
  uniqBy(
    errors.filter((error) => !items.some((item) => item.error.property === error.property)),
    (error) => `${error.property} ${error.name}`,
  ).map((error) => `${error.property} ${error.name}`)

/** Replaces the objects in arrays with empty objects, so the fields of the array items are empty. */
const emptyArrayItems = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => (isPlainObject(item) ? {} : emptyArrayItems(item)))
  }
  if (isPlainObject(value)) {
    return mapValues(value as GenericObjectType, emptyArrayItems)
  }

  return value
}

describe('getSummaryJsonErrorItems', () => {
  const exampleFormPairs = getExampleFormPairs()

  describe('lists the errors of the displayed fields and arrays', () => {
    const formDefinitions = uniqBy(
      exampleFormPairs.map(({ formDefinition }) => formDefinition),
      (formDefinition) => formDefinition.slug,
    )
    const cases = [
      ...formDefinitions.map(({ slug, schema }) => ({
        name: `${slug}: empty data`,
        schema,
        formData: withDefaults(schema, {}),
      })),
      ...exampleFormPairs.flatMap(({ formDefinition: { schema }, exampleForm }) => [
        {
          name: `${exampleForm.name}: example data`,
          schema,
          formData: withDefaults(schema, exampleForm.formData),
        },
        {
          name: `${exampleForm.name}: example data with empty array items`,
          schema,
          formData: withDefaults(
            schema,
            emptyArrayItems(exampleForm.formData) as GenericObjectType,
          ),
        },
      ]),
    ]

    test.each(cases)('$name', ({ schema, formData }) => {
      const validationData = validate(schema, formData)
      const items = getSummaryJsonErrorItems(getSteps(schema, formData), validationData)

      expect({
        items: describeItems(items),
        leftOutErrors: getLeftOutErrors(validationData.errors, items),
      }).toMatchSnapshot()
    })
  })

  describe('Žiadateľ step of stanovisko k investičnému zámeru', () => {
    const schema = getSchema('stanovisko-k-investicnemu-zameru')
    const stepId = 'root_ziadatel'
    const asCompany = withDefaults(schema, { ziadatel: { ziadatelTyp: 'pravnickaOsoba' } })
    const asPerson = withDefaults(schema, { ziadatel: { ziadatelTyp: 'fyzickaOsoba' } })
    // Submitted as a company with all the fields empty
    const validationData = validate(schema, asCompany)

    test('lists the fields in the order of the form', () => {
      const items = getSummaryJsonErrorItems(getSteps(schema, asCompany, stepId), validationData)

      expect(items.map(getLabel)).toEqual([
        'Obchodné meno',
        'IČO',
        'Adresa sídla',
        'Mesto',
        'PSČ',
        'Kontaktná osoba',
        'Email',
        'Telefónne číslo',
      ])
    })

    test('leaves out the fields hidden after the validation', () => {
      // Switched to a person: the company fields are hidden, the address fields are displayed with other labels
      const items = getSummaryJsonErrorItems(getSteps(schema, asPerson, stepId), validationData)

      expect(items.map(getLabel)).toEqual([
        'Korešpondenčná adresa',
        'Mesto',
        'PSČ',
        'Email',
        'Telefónne číslo',
      ])
    })

    test('leaves out a field once RJSF removes its errors from `errorSchema`', () => {
      // RJSF does this when the field changes (in `Form`, not exported)
      const errorSchema = structuredClone(validationData.errorSchema)
      unsetByPath(errorSchema, ['ziadatel', 'email'])

      const items = getSummaryJsonErrorItems(getSteps(schema, asCompany, stepId), {
        errors: validationData.errors,
        errorSchema,
      })

      expect(items.map(getLabel)).not.toContain('Email')
      expect(items).toHaveLength(7)
    })
  })

  test('names the array items a field is in', () => {
    const schema = getSchema('ziadost-o-uzemnoplanovaciu-informaciu')
    const formData = withDefaults(schema, {
      detailAUcel: { informacieOLokalite: { lokality: [{}, {}] } },
    })
    const items = getSummaryJsonErrorItems(
      getSteps(schema, formData, 'root_detailAUcel'),
      validate(schema, formData),
    )

    expect(items.map((item) => [item.arrayItemTitles, getLabel(item)])).toEqual([
      [[], 'Katastrálne územie'],
      [['Lokalita č. 1'], 'Parcelné číslo'],
      [['Lokalita č. 1'], 'Register parcely'],
      [['Lokalita č. 1'], 'Ulica a číslo / popis lokality'],
      [['Lokalita č. 2'], 'Parcelné číslo'],
      [['Lokalita č. 2'], 'Register parcely'],
      [['Lokalita č. 2'], 'Ulica a číslo / popis lokality'],
      [[], 'Účel územnoplánovacej informácie'],
    ])
  })
})
