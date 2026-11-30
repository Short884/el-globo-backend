/**
 * Roles del sistema (R1 - Autenticación y Roles).
 * Definen a qué panel se redirige a cada usuario y qué permisos posee.
 */
export enum Role {
  PUBLICO = 'PUBLICO',
  ADMIN = 'ADMIN',
  COBRADOR = 'COBRADOR',
  INSTRUCTOR = 'INSTRUCTOR',
  SOCIO = 'SOCIO',
}