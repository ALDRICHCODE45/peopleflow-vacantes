package email

import (
	"bytes"
	"errors"
)

// Cognito account emails (odd/tasks/cognito-custom-message.md, S1–S5, S8):
// the same «03 · Centrada» layout as the notifications, without a button,
// «Mis preferencias» or an unsubscribe link, plus a large one-time code
// block. Nothing here knows about deliveries, signers or notification types;
// the Custom Message trigger picks a kind and renders it.

// AccountKind names one Cognito account email.
type AccountKind string

// The account email kinds (S8). The Cognito trigger sources map as:
// CustomMessage_SignUp → AccountSignUp, CustomMessage_ResendCode →
// AccountResendCode, CustomMessage_ForgotPassword → AccountForgotPassword,
// CustomMessage_UpdateUserAttribute and CustomMessage_VerifyUserAttribute →
// AccountEmailChange, CustomMessage_AdminCreateUser → AccountInvitation.
const (
	AccountSignUp         AccountKind = "sign_up"
	AccountResendCode     AccountKind = "resend_code"
	AccountForgotPassword AccountKind = "forgot_password"
	AccountEmailChange    AccountKind = "email_change"
	AccountInvitation     AccountKind = "invitation"
)

// Cognito placeholders; they must reach the HTML literally (Cognito
// replaces them after the trigger returns).
const (
	AccountCodePlaceholder     = "{####}"
	AccountUsernamePlaceholder = "{username}"
)

// Account design labels (S8, verbatim).
const (
	AccountEyebrow    = "Tu cuenta"
	AccountFooterLine = "Recibes este correo porque alguien usó esta dirección en PeopleFlow."
)

// Account seal glyphs: «@» for the emails about an address or its code, «+»
// (the design's «new» symbol) for the invitation.
const (
	accountGlyphAddress = "@"
	accountGlyphNew     = "+"
)

// AccountView is everything one account email shows. Subject, Heading, Line
// and FooterLine are required; Code, Note and Eyebrow are optional (empty →
// the block is omitted). Glyph empty → «@».
type AccountView struct {
	Subject, Heading, Line string
	// Code is shown in the large code block, usually AccountCodePlaceholder.
	Code       string
	Note       string
	Eyebrow    string
	FooterLine string
	Glyph      string
}

// AccountKinds lists the account email kinds in S8 order.
var AccountKinds = []AccountKind{AccountSignUp, AccountResendCode, AccountForgotPassword, AccountEmailChange, AccountInvitation}

// AccountEmails is the S8 copy of each kind (Mexican «tú»), ready for
// RenderAccount.
var AccountEmails = map[AccountKind]AccountView{
	AccountSignUp: accountEmail(accountGlyphAddress,
		"Confirma tu cuenta de PeopleFlow",
		"Confirma tu correo",
		"Escribe este código en PeopleFlow para activar tu cuenta.",
		"El código vence en 24 horas. Si no creaste una cuenta, ignora este correo."),
	AccountResendCode: accountEmail(accountGlyphAddress,
		"Tu nuevo código de PeopleFlow",
		"Tu nuevo código",
		"Escribe este código en PeopleFlow para confirmar tu correo.",
		"El código vence en 24 horas. Los códigos anteriores ya no funcionan."),
	AccountForgotPassword: accountEmail(accountGlyphAddress,
		"Restablece tu contraseña de PeopleFlow",
		"Restablece tu contraseña",
		"Escribe este código en PeopleFlow para crear una contraseña nueva.",
		"El código vence en 1 hora. Si no lo pediste, ignora este correo: tu contraseña no cambia."),
	AccountEmailChange: accountEmail(accountGlyphAddress,
		"Confirma tu nuevo correo de PeopleFlow",
		"Confirma tu nuevo correo",
		"Escribe este código en PeopleFlow para confirmar el cambio de correo de tu cuenta.",
		"Si no pediste este cambio, ignora este correo y cambia tu contraseña."),
	AccountInvitation: accountEmail(accountGlyphNew,
		"Te invitaron a PeopleFlow",
		"Tu cuenta está lista",
		"Tu usuario es "+AccountUsernamePlaceholder+". Entra con esta contraseña temporal; te pediremos cambiarla.",
		"La contraseña temporal vence en 7 días."),
}

func accountEmail(glyph, subject, heading, line, note string) AccountView {
	return AccountView{Subject: subject, Heading: heading, Line: line, Code: AccountCodePlaceholder, Note: note,
		Eyebrow: AccountEyebrow, FooterLine: AccountFooterLine, Glyph: glyph}
}

// AccountSettings configure RenderAccount.
type AccountSettings struct {
	// AppBaseURL is the frontend origin: the logo link and the logo images.
	AppBaseURL string
	// PostalAddress is the legal line's address; empty → DefaultPostalAddress.
	PostalAddress string
}

// AccountMessage is a rendered account email.
type AccountMessage struct {
	Subject, HTML, Text string
}

// accountTone is the brand tone of every account email (no urgency).
var accountTone = tones[tonePrimary]

// RenderAccount renders an account email with the notification layouts.
// Values are cleaned like notification variables and escaped by
// html/template; the Cognito placeholders pass unchanged.
func RenderAccount(s AccountSettings, v AccountView) (AccountMessage, error) {
	base, err := absoluteHTTP(s.AppBaseURL)
	if err != nil {
		return AccountMessage{}, errors.New("email: invalid app base URL")
	}
	legal, err := legalLine(s.PostalAddress)
	if err != nil {
		return AccountMessage{}, err
	}
	data := layoutData{
		Subject:     clean(v.Subject),
		Heading:     clean(v.Heading),
		Line:        clean(v.Line),
		FooterLine:  clean(v.FooterLine),
		Code:        clean(v.Code),
		Note:        clean(v.Note),
		Eyebrow:     clean(v.Eyebrow),
		Glyph:       clean(v.Glyph),
		HomeURL:     base,
		LogoURL:     base + PathEmailLogo,
		LogoDarkURL: base + PathEmailLogoDark,
		Tone:        accountTone,
		Legal:       legal,
	}
	if data.Subject == "" || data.Heading == "" || data.Line == "" || data.FooterLine == "" {
		return AccountMessage{}, errors.New("email: account subject, heading, line and footer line required")
	}
	if data.Glyph == "" {
		data.Glyph = accountGlyphAddress
	}
	data.GlyphSize = glyphFontSize(data.Glyph)
	data.Body = richBody(data.Line, accountTone)

	var text, html bytes.Buffer
	if err := textLayout.Execute(&text, data); err != nil {
		return AccountMessage{}, errors.New("email: text layout failed")
	}
	if err := htmlLayout.Execute(&html, data); err != nil {
		return AccountMessage{}, errors.New("email: html layout failed")
	}
	return AccountMessage{Subject: data.Subject, HTML: html.String(), Text: text.String()}, nil
}
