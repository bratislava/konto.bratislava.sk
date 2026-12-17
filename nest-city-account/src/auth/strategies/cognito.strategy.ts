import { Injectable } from '@nestjs/common'
import { PassportStrategy } from '@nestjs/passport'
import { passportJwtSecret } from 'jwks-rsa'
import { ExtractJwt, Strategy } from 'passport-jwt'

import BaConfigService from '../../config/ba-config.service'
import { IdentityVerificationService } from '../../identity-verification/identity-verification.service'
import {
  CognitoAccessTokenDto,
  CognitoGetUserDataWithTier,
  CognitoUserAttributesEnum,
} from '../../utils/global-dtos/cognito.dto'
import { CognitoSubservice } from '../../utils/subservices/cognito.subservice'

@Injectable()
export class CognitoStrategy extends PassportStrategy(Strategy, 'cognito-strategy') {
  constructor(
    private cognitoSubservice: CognitoSubservice,
    private identityVerificationService: IdentityVerificationService,
    baConfigService: BaConfigService
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      issuer: `https://cognito-idp.${baConfigService.cognito.region}.amazonaws.com/${baConfigService.cognito.userPoolId}`,
      algorithms: ['RS256'],
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 5,
        jwksUri: `https://cognito-idp.${baConfigService.cognito.region}.amazonaws.com/${baConfigService.cognito.userPoolId}/.well-known/jwks.json`,
      }),
    })
  }

  // From the database: users can change `custom:account_type`, `custom:tier` is only a cache.
  async validate(payload: CognitoAccessTokenDto): Promise<CognitoGetUserDataWithTier> {
    const data = await this.cognitoSubservice.getDataFromCognito(payload.sub)
    const { accountType, tier } = await this.identityVerificationService.getIdentity(
      data.idUser,
      data[CognitoUserAttributesEnum.ACCOUNT_TYPE]
    )
    return Object.assign(data, { [CognitoUserAttributesEnum.ACCOUNT_TYPE]: accountType, tier })
  }
}
