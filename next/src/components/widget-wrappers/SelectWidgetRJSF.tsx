import { WithEnumOptions } from '@konto-shared/forms/form-utils/WithEnumOptions'
import { mergeEnumOptionsMetadata } from '@konto-shared/forms/generator/optionItems'
import { SelectUiOptions } from '@konto-shared/forms/generator/uiOptionsTypes'
import { WidgetProps } from '@rjsf/utils'
import { useMemo } from 'react'

import SelectField, {
  SelectOption,
} from '@/src/components/widget-components/SelectField/SelectField'
import WidgetWrapper from '@/src/components/widget-wrappers/WidgetWrapper'

interface SelectWidgetRJSFProps extends WidgetProps {
  options: WithEnumOptions<SelectUiOptions>
  value: string | undefined
  onChange: (value?: string) => void
}

const SelectWidgetRJSF = ({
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
}: SelectWidgetRJSFProps) => {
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

  const mergedOptions = useMemo(
    () => mergeEnumOptionsMetadata(enumOptions, enumMetadata),
    [enumOptions, enumMetadata],
  )
  const selectValue = mergedOptions.find((option) => option.value === value)

  const handleChange = (newValue: SelectOption | null) =>
    onChange(newValue ? newValue.value : undefined)

  return (
    <WidgetWrapper id={id} options={options}>
      <SelectField
        isMulti={false}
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
        options={mergedOptions}
        placeholder={placeholder}
        displayOptionalLabel
        value={selectValue}
        onChange={handleChange}
      />
    </WidgetWrapper>
  )
}

export default SelectWidgetRJSF
