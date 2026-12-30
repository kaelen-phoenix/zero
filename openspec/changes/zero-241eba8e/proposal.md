# Proposal

## Why

Cada solicitud de cambio nueva que abra la fábrica, en todos tus proyectos, va a traer al final una sección corta llamada "Para aprender". Te cuenta qué archivos importan y para qué sirve cada uno, qué hace cada parte y en qué línea está lo que pediste, una sola idea nueva de programación con ese mismo código como ejemplo, y algo para probar o mirar. Zero comprueba que los archivos y las líneas citados sean parte del cambio y copia el código del ejemplo directamente del archivo, para que no aparezca código inventado. El resto de la descripción queda igual, con el costo y la firma al pie. Si la explicación no sale bien, la solicitud se abre igual, sin esa sección. Viene activa y la podés apagar en cada línea con `learning: false`. Suma una llamada corta a un agente por cada solicitud de cambio.

## What Changes

- Sección "Para aprender" en las solicitudes de cambio
- Supuesto: "Al final" se interpreta como la última sección de contenido, antes del pie con el costo y la firma, porque la especificación factory-signature exige que la firma sea el último párrafo.
- Supuesto: Zero comprueba archivos, líneas y fragmento, pero no puede garantizar que cada frase explicativa sea correcta; eso depende de las instrucciones y del motor.
- Supuesto: "Cada solicitud de cambio" tiene excepciones: si la explicación falla dos veces o no hay motor o presupuesto, se abre sin la sección, para no frenar la entrega.
- Supuesto: Suma una llamada a un agente por solicitud, con su costo o consumo de cupo y algo de demora. Se genera antes de la aprobación para integrar, así que se gasta aunque después se rechace.
- Supuesto: Las solicitudes ya abiertas no reciben la sección y las actualizaciones conservan la explicación original, que puede quedar desactualizada respecto de los commits nuevos.
- Supuesto: El idioma es siempre castellano con voseo, como el resto de lo que zero muestra; no hay una opción de idioma.
- Supuesto: publicText puede reemplazar por "(ruta local)" rutas web como /api/orders y alterar menciones con @ dentro del fragmento de código. Se prioriza no publicar datos locales.
- Supuesto: La opción no viaja a otras máquinas de una fábrica distribuida: si la apagás en una, hay que apagarla también en el archivo de las demás.
- Supuesto: Un agente propio que ya se llame `learning` sigue funcionando, pero su nombre coincide con el de esta llamada en las trazas.

## Capabilities

### New Capabilities

### Modified Capabilities
- `production-line`: Sección "Para aprender" en las solicitudes de cambio

## Impact

Generado por zero para el trabajo 241eba8e.
