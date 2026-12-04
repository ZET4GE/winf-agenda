import bcrypt from "bcryptjs";
const pw = process.argv[2];
if (!pw) { console.error('Uso: npm run hash-password -- "contraseña"'); process.exit(1); }
// $ se escapa para que dotenv no lo interprete
console.log(bcrypt.hashSync(pw, 12).replace(/\$/g, "\\$"));
