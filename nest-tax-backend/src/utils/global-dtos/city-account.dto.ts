import express from 'express'
import { ResponseUserDataDto } from 'openapi-clients/city-account'

export interface BratislavaUserDto extends ResponseUserDataDto {
  // We know that birthNumber is not null, see VerifiedPhysicalPersonGuard.
  birthNumber: string
}

/** Set by `VerifiedPhysicalPersonGuard`, read by `@BratislavaUser()`. */
export interface RequestWithBratislavaUser extends express.Request {
  bratislavaUser?: BratislavaUserDto
}
