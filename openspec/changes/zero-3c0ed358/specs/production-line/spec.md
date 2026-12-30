# Spec Delta

## ADDED Requirements

### Requirement: Retroalimentación de verify sin secuencias de escape
Cuando un comando de verificación falla, la retroalimentación que devuelve `verify` MUST NOT contener secuencias de escape ANSI de tipo CSI (`ESC [ … letra final`) ni OSC (`ESC ] …` terminada en BEL o en `ESC \`), y SHALL conservar el resto del texto de la salida.

#### Scenario: Salida con colores
- **WHEN** un comando termina con código distinto de cero y su salida trae `ESC[90mstdout ESC[2m`, `ESC[32m✓ESC[39m` y `ESC[31m3 failedESC[39m`
- **THEN** la retroalimentación no contiene el carácter ESC ni restos como `[90m` o `[39m`, y contiene `stdout`, `✓` y `3 failed`

#### Scenario: Secuencias OSC
- **WHEN** la salida de un comando fallido trae un hipervínculo OSC 8 alrededor de un texto (terminado en `ESC \`) y un título de ventana OSC 0 terminado en BEL y con espacios
- **THEN** la retroalimentación conserva el texto del vínculo y el texto que rodea al título, sin la URL, el título ni el carácter ESC

#### Scenario: Comando que supera el tiempo límite
- **WHEN** un comando se corta por tiempo y su salida parcial trae colores
- **THEN** la retroalimentación dice que superó el tiempo límite y la salida incluida no contiene el carácter ESC

### Requirement: El recorte se aplica al texto limpio
`verify` SHALL quitar las secuencias de escape antes de quedarse con los últimos 8.000 caracteres de la salida, de modo que los códigos no consuman parte de ese cupo.

#### Scenario: Los colores no desplazan contenido
- **WHEN** la salida de un comando fallido tiene una primera línea `test-en-rojo` seguida de menos de 8.000 caracteres de texto visible, pero más de 8.000 contando los códigos de color
- **THEN** la retroalimentación contiene `test-en-rojo`

### Requirement: Los problemas de la máquina se detectan sobre el texto limpio
La detección de fallas de la máquina y la eliminación de avisos de Node SHALL aplicarse a la salida ya sin secuencias de escape.

#### Scenario: Timeout partido por colores
- **WHEN** un comando falla con `Test timed out in ESC[33m5000ms ESC[39m` en su salida
- **THEN** `verify` lo corre una segunda vez, igual que con la salida sin colores

#### Scenario: Aviso de Node coloreado
- **WHEN** la salida de un comando fallido trae una línea `(node:1) Warning: x` envuelta en códigos de color
- **THEN** la retroalimentación no contiene esa línea
