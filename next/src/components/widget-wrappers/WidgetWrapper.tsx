import { WidgetUiOptions } from '@konto-shared/forms/generator/uiOptionsTypes'
import { PropsWithChildren } from 'react'

import CustomComponents from '@/src/components/widget-components/CustomComponents/CustomComponents'
import cn from '@/src/utils/cn'

type WidgetWrapperProps = PropsWithChildren<{
  id: string
  options: WidgetUiOptions
  className?: string
}>

const WidgetWrapper = ({ id, options, className, children }: WidgetWrapperProps) => {
  const { className: optionsClassName, rightComponents, belowComponents } = options

  const hasRightComponents = rightComponents && rightComponents?.length > 0
  const hasBelowComponents = belowComponents && belowComponents?.length > 0

  return (
    <div id={id ?? undefined} className={cn('flex flex-col gap-4', className, optionsClassName)}>
      {hasRightComponents ? (
        <div className="lg:grid lg:grid-cols-2 lg:gap-4">
          <div>{children}</div>
          <div>
            <CustomComponents id={id} components={rightComponents} />
          </div>
        </div>
      ) : (
        <div>{children}</div>
      )}
      {hasBelowComponents && <CustomComponents id={id} components={belowComponents} />}
    </div>
  )
}

export default WidgetWrapper
