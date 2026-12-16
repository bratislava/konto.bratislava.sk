import { WithEnumOptions } from '@konto-shared/forms/form-utils/WithEnumOptions'
import { mergeEnumOptionsMetadata } from '@konto-shared/forms/generator/optionItems'
import { SelectUiOptions } from '@konto-shared/forms/generator/uiOptionsTypes'
import { WidgetProps } from '@rjsf/utils'
import { useMemo } from 'react'

import SelectField, {
  SelectOption,
} from '@/src/components/widget-components/SelectField/SelectField'
import WidgetWrapper from '@/src/components/widget-wrappers/WidgetWrapper'
import { isDefined } from '@/src/frontend/utils/general'

interface SelectMultipleWidgetRJSFProps extends WidgetProps {
  options: WithEnumOptions<SelectUiOptions>
  value: string[] | undefined
  onChange: (value?: string[]) => void
}

const SelectMultipleWidgetRJSF = ({
  id,
  label,
  options,
  value,
  required,
  disabled,
  placeholder,
  onChange,
  rawErrors,
  readonly,
}: SelectMultipleWidgetRJSFProps) => {
  const {
    enumOptions,
    enumMetadata,
    helptext,
    helptextMarkdown,
    helptextFooter,
    helptextFooterMarkdown,
    className,
    size,
    labelSize,
  } = options

  const selectOptions = useMemo(
    () => mergeEnumOptionsMetadata(enumOptions, enumMetadata),
    [enumOptions, enumMetadata],
  )
  const selectValue = useMemo(() => {
    if (!value) {
      return []
    }

    return value
      .map((value) => selectOptions.find((option) => option.value === value))
      .filter(isDefined)
  }, [value, selectOptions])

  const handleChange = (newValue: readonly SelectOption[]) =>
    onChange(newValue.map((option) => option.value).filter(isDefined))

  return (
    <WidgetWrapper id={id} options={options}>
      <SelectField
        isMulti
        label={label}
        helptext={helptext}
        helptextMarkdown={helptextMarkdown}
        helptextFooter={helptextFooter}
        helptextFooterMarkdown={helptextFooterMarkdown}
        errorMessage={rawErrors}
        isRequired={required}
        isDisabled={disabled || readonly}
        className={className}
        size={size}
        labelSize={labelSize}
        options={selectOptions}
        placeholder={placeholder}
        displayOptionalLabel
        value={selectValue}
        onChange={handleChange}
      />
    </WidgetWrapper>
  )
}

export default SelectMultipleWidgetRJSF
