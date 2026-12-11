import { Button, Typography } from '@bratislava/component-library'
import { getArrayItemTitle } from '@konto-shared/forms/form-utils/getArrayItemTitle'
import { getObjectFieldInfo } from '@konto-shared/forms/form-utils/getObjectFieldInfo'
import { ArrayFieldUiOptions } from '@konto-shared/forms/generator/uiOptionsTypes'
import {
  ArrayFieldItemTemplateProps,
  FormContextType,
  getUiOptions,
  RJSFSchema,
  StrictRJSFSchema,
} from '@rjsf/utils'
import { useTranslation } from 'next-i18next/pages'

import Icon from '@/src/components/icon-components/Icon'
import cn from '@/src/utils/cn'

/**
 * Our custom implementation of https://github.com/rjsf-team/react-jsonschema-form/blob/main/packages/material-ui/src/ArrayFieldItemTemplate/ArrayFieldItemTemplate.tsx
 */
const BAArrayFieldItemTemplate = <
  T = any,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = any,
>(
  props: ArrayFieldItemTemplateProps<T, S, F>,
) => {
  const { t } = useTranslation()

  const { children, buttonsProps, index, parentUiSchema } = props
  const { hasRemove } = buttonsProps
  const { parentId } = getObjectFieldInfo(buttonsProps.fieldPathId)
  const parentUiOptions = getUiOptions(parentUiSchema) as ArrayFieldUiOptions
  const { variant, itemTitle } = parentUiOptions

  const boxStyle = cn({
    'rounded-lg border border-zinc-300 bg-white p-4 lg:px-6 lg:pt-8 lg:pb-6':
      variant === 'topLevel',
    'rounded-lg bg-gray-50': variant === 'nested',
  })

  const headingStyle = cn('flex items-center gap-8', {
    'mb-8': variant === 'topLevel',
    'border-b border-gray-200 px-4 py-5 lg:px-6': variant === 'nested',
  })

  const contentStyle = cn({
    'px-4 py-5 lg:px-6': variant === 'nested',
  })

  const title = getArrayItemTitle(itemTitle, index)

  const onRemoveItemPatched = () => {
    // The RJSF expects the event to have a `preventDefault` method, but the `onPress` handler
    // does not provide it. We need to patch it in order to make the RJSF work.
    buttonsProps.onRemoveItem({ preventDefault: () => {} })
  }

  return (
    <div className={boxStyle} data-cy={`section-${parentId}-${index}`}>
      <div className={headingStyle}>
        {variant === 'topLevel' && (
          <Typography variant="h3" className="grow">
            {title}
          </Typography>
        )}
        {variant === 'nested' && (
          <Typography variant="h4" className="grow">
            {title}
          </Typography>
        )}
        {hasRemove && (
          <Button
            variant="icon-wrapped"
            icon={<Icon name="clear" />}
            // TODO: Improve message
            aria-label={t('BAArrayFieldItemTemplate.aria.remove')}
            onPress={onRemoveItemPatched}
            className="self-start"
          />
        )}
      </div>
      <div className={contentStyle}>{children}</div>
    </div>
  )
}

export default BAArrayFieldItemTemplate
