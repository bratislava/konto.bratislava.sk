import { Button } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'
import React, { ReactNode } from 'react'

import Icon from '@/src/components/icon-components/Icon'
import MLink from '@/src/components/simple-components/MLink'
import cn from '@/src/utils/cn'

type AlertButtonBase = {
  title: string
  handler?: () => void | Promise<boolean>
  link?: string
}

type AlertButtonsBase = {
  buttons?: AlertButtonBase[]
  className?: string
}

const AlertButtons = ({ buttons, className }: AlertButtonsBase) => {
  return buttons && buttons?.length > 0 ? (
    <div className={cn('flex w-max items-start gap-5', className)}>
      {buttons?.map((button, i) => (
        <React.Fragment key={i}>
          {button.link ? (
            <MLink
              className="w-max text-size-p-small-r font-medium underline underline-offset-4 lg:text-size-p-small"
              href={button.link}
              data-cy="alert-container-button"
            >
              {button.title}
            </MLink>
          ) : (
            <Button
              variant="unstyled"
              className="w-max text-size-p-small-r font-medium underline underline-offset-4 lg:text-size-p-small"
              onClick={button.handler}
            >
              {button.title}
            </Button>
          )}
        </React.Fragment>
      ))}
    </div>
  ) : null
}

export type AlertProps = {
  title?: string
  message?: ReactNode
  type: 'error' | 'success' | 'info' | 'warning'
  close?: () => void
  className?: string
  buttons?: AlertButtonBase[]
  fullWidth?: boolean
  solid?: boolean
  /**
   * @default true
   */
  hasIcon?: boolean
  /** Replaces the icon of the `type`, e.g. with a spinner. */
  icon?: ReactNode
}

/**
 * Figma: https://www.figma.com/design/17wbd0MDQcMW9NbXl6UPs8/DS--Component-library?node-id=16846-12975&m=dev
 */

// TODO: implement design system Alert
const Alert = ({
  title,
  message,
  type,
  close,
  className,
  buttons,
  fullWidth = false,
  solid = false,
  hasIcon = true,
  icon,
}: AlertProps) => {
  const { t } = useTranslation()

  const icons = {
    error: <Icon name="error" className="size-6" />,
    success: <Icon name="check-circle" className="size-6" />,
    info: <Icon name="info" className="size-6" />,
    warning: <Icon name="warning" className="size-6" />,
  }

  const alertContainer = cn(
    'flex w-full flex-col items-start gap-2 rounded-lg p-3 lg:p-4',
    className,
    {
      'bg-negative-100 text-negative-700': type === 'error' && !solid,
      'bg-success-50 text-success-700': type === 'success' && !solid,
      'bg-gray-100 text-gray-700': type === 'info' && !solid,
      'bg-background-warning-soft-default text-warning-700': type === 'warning' && !solid,

      'bg-negative-700 text-white': type === 'error' && solid,
      'bg-success-700 text-white': type === 'success' && solid,
      'bg-gray-700 text-white': type === 'info' && solid,
      'bg-warning-700 text-white': type === 'warning' && solid,
    },
    { 'max-w-[480px]': !fullWidth },
  )

  const contentStyle = cn('w-full text-size-p-small-r lg:text-size-p-small', {
    'font-semibold': title,
    'text-white': solid,
    'text-gray-700': !solid,
  })

  return (
    <div className={alertContainer} data-cy="alert-container">
      <div className="flex w-full justify-between">
        <div className="flex w-full gap-[14px]">
          {hasIcon && (
            <span className="flex min-w-[22px] justify-center">{icon ?? icons[type]}</span>
          )}
          <div className={contentStyle} data-cy="alert-container-title">
            {title || message}
          </div>
        </div>
        {close && (
          <Button
            variant="icon-wrapped-negative-margin"
            icon={<Icon name="close" className="size-6" />}
            onPress={close}
            aria-label={t('Alert.aria.close')}
          />
        )}
      </div>
      {message && title && (
        <div
          className={cn('w-full pl-9 text-size-p-small-r lg:text-size-p-small', {
            'text-gray-0': solid,
            'text-gray-700': !solid,
          })}
          data-cy="alert-container-content"
        >
          {title && message}
        </div>
      )}
      <AlertButtons className="pl-9" buttons={buttons} />
    </div>
  )
}

export default Alert
