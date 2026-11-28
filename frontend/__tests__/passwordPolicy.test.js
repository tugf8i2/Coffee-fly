import { isValidPassword } from '../src/servicios/politicaContrasena';

test.each(['Abcdefgh', 'Admin123', 'Árboles1', 'Aa' + 'x'.repeat(18)])('acepta contraseña válida %s', (password) => {
  expect(isValidPassword(password)).toBe(true);
});
test.each(['', 'Abcdef', 'Abcdefg', 'Árboles', 'abcdefg', 'ABCDEFG', '1234567', 'Aa' + 'x'.repeat(19)])('rechaza contraseña inválida %s', (password) => {
  expect(isValidPassword(password)).toBe(false);
});
