```mermaid
---
config:
  theme: 'dark'
  sequence:
    mirrorActors: true
    noteMargin: 15
    boxTextMargin: 7
    bottomMarginAdj: 30
  themeVariables:
    fontFamily: "Inter, Segoe UI, Roboto, Arial"
    noteBkgColor: "#081127"
    noteTextColor: "#E5E7EB"
    noteBorderColor: "#374151"
    # Actor styling
    actorBkg: "#0B1220"
    actorBorder: "#334155"
    actorTextColor: "#E5E7EB"
    # Lines/text
    lineColor: "#94A3B8"
    textColor: "#E5E7EB"
---
sequenceDiagram
    autonumber
    participant OAC as OAC<br/>(OAuth2 Client)
    actor UA as User Agent<br/>(Browser)
    participant CAB as CAB<br/>(City Account Back End)
    participant CAF as CAF<br/>(City Account Front End)
    participant COG as COG<br/>(Cognito / Upstream IdP)

    rect rgb(127, 75, 68)
        Note over OAC, CAF: OAuth 2.0 Authorization Request (RFC 6749) + PKCE (RFC 7636)
        OAC ->> UA: Redirect to CAB<br/>/oauth2/authorize (link/redirect)
        UA ->> CAB: GET /oauth2/authorize<br/>response_type=code&client_id&redirect_uri&state<br/>&code_challenge&code_challenge_method&scope
        alt if scope is 'identity:verified'
            CAB -->> UA: 303 See Other → redirect CAF<br/>/oauth?authRequestId=…&isOAuth=true<br/>&isIdentityVerificationRequired=true
            UA ->> CAF: GET /oauth?authRequestId=…&isOAuth=true&isIdentityVerificationRequired=true
        else if scope is empty
            CAB -->> UA: 303 See Other → redirect CAF<br/>/oauth?authRequestId=…&isOAuth=true
            UA ->> CAF: GET /oauth?authRequestId=…&isOAuth=true
        end
    end

    rect rgb(64, 102, 65)
        Note over CAB, CAF: OAuth2 Client Info Retrieval
        CAF ->> CAB: GET /oauth2/info?authRequestId=…
        CAB -->> CAF: 200 OK {clientId, clientName}
    end

    rect rgb(40, 98, 123)
        alt User NOT logged in
            Note over CAF, COG: SSO OpenID Connect login<br/>(only if not already logged in)
            CAF ->> COG: Start Cognito login
            COG -->> CAF: Tokens<br/>(accessToken / idToken / refreshToken)
        else user IS logged in
            Note over CAF: Existing SSO session<br/>skip login
            CAF -->> CAF: SKIP<br/>(using already existing refresh token)
        end
    end

    rect rgb(109, 77, 116)
        alt isIdentityVerificationRequired is true
            alt user NOT verified
                Note over CAB, CAF: Identity Verification
            else User IS verified
                Note over CAF: Skip (already verified)
            end
        else isIdentityVerificationRequired is false or not defined
            Note over CAF: Skip (verification not required)
        end
    end

    rect rgb(79, 88, 132)
        Note over UA, COG: Non-standard "token staging" bridge
        CAF ->> CAB: POST /oauth2/store (Bearer accessToken)<br/>{ authRequestId, refreshToken }
        CAB ->> COG: send InitiateAuthCommand (refreshToken)
        COG -->> CAB: Tokens (accessToken / idToken)
        rect rgb(101, 92, 40)
            CAB -->> CAB: Check the tokens belong to the logged-in user (sub).<br/>Compute and store tokens for client in DB, with the user's sub.<br/>Tokens are formed using the original Cognito token,<br/>clientID and computed using encryption.<br/>The tokens are opaque for the client.
        end
        CAB -->> CAF: 200 OK
        CAF ->> CAB: GET /oauth2/continue?authRequestId=… (Bearer accessToken)
        CAB -->> CAB: Check the caller is the user whose tokens are stored,<br/>generate the authorization code
        CAB -->> CAF: 200 OK { redirectUrl: redirect_uri?code=…&state=… }
        CAF ->> UA: Navigate to redirectUrl
    end

    rect rgb(124, 73, 89)
        Note over OAC, CAB: OAuth 2.0 Token Exchange (RFC 6749) + PKCE verification (RFC 7636)
        UA ->> OAC: Load redirect_uri with code (+ state)
        OAC ->> CAB: POST /oauth2/token<br/>grant_type=authorization_code, code, redirect_uri,code_verifier, client auth
        rect rgb(101, 92, 40)
            CAB ->> CAB: Load and delete stored tokens from DB.
        end
        CAB -->> OAC: 200 OK<br/>(token response: the tokens from DB)
        Note over OAC: Tokens are OPAQUE to client.<br/>Client uses them as is.<br/>Only CAB can decrypt and validate.
    end
```
