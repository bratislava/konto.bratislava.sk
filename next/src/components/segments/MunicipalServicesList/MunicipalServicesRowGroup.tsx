import { PropsWithChildren } from 'react'

/**
 * Bordered box that groups `MunicipalServiceListItem` rows.
 *
 * Figma: https://www.figma.com/design/0VrrvwWs7n3T8YFzoHe92X/BK--Dizajn--DEV-?node-id=19888-12746
 */
const MunicipalServicesRowGroup = ({ children }: PropsWithChildren) => (
  <ul className="flex w-full flex-col rounded-lg border border-border-passive-primary bg-background-passive-base py-2">
    {children}
  </ul>
)

export default MunicipalServicesRowGroup
