-- Perfil del personal: foto (data URL JPEG/WebP reducida en el navegador), teléfono y correo de contacto.
ALTER TABLE users ADD COLUMN photo TEXT;
ALTER TABLE users ADD COLUMN phone TEXT;
ALTER TABLE users ADD COLUMN email TEXT;
