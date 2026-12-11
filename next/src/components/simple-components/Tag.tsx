import { Typography } from '@bratislava/component-library'

import cn from '@/src/utils/cn'

type Props = {
  variant?: 'default' | 'warning' | 'success' | 'error'
  /** `tiny` uses the smaller medium text, e.g. for tags in service list rows */
  size?: 'tiny' | 'small' | 'large'
  text: string
}

/**
 * Figma: https://www.figma.com/design/17wbd0MDQcMW9NbXl6UPs8/DS--Component-library?node-id=16846-13191&m=dev
 * TODO align with design system
 */

const Tag = ({ variant = 'default', text, size = 'small' }: Props) => {
  return (
    <div
      className={cn(
        'flex items-center rounded-sm px-2 py-0.5',
        { 'py-1': size === 'large' },
        'bg-background-passive-secondary text-content-passive-secondary',
        {
          'bg-background-success-soft-default text-content-success-default': variant === 'success',
          'bg-background-warning-soft-default text-content-warning-default': variant === 'warning',
          'bg-background-error-soft-default text-content-error-default': variant === 'error',
        },
      )}
    >
      <Typography
        variant={size === 'tiny' ? 'p-tiny' : 'p-small'}
        className={cn('inline-block cursor-default select-none', {
          'font-medium': size === 'tiny',
        })}
      >
        {text}
      </Typography>
    </div>
  )
}

export default Tag
