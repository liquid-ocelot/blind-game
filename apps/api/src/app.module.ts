import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { GameModule } from './modules/game/game.module';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';

const getMusicRootPath = () => {
  const homedirMusica = join(homedir(), 'musica');
  const localMusic = join(process.cwd(), 'music');
  const apiMusic = join(process.cwd(), 'apps', 'api', 'music');

  if (existsSync(homedirMusica)) return homedirMusica;
  if (existsSync(localMusic)) return localMusic;
  if (existsSync(apiMusic)) return apiMusic;
  return homedirMusica;
};

@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: getMusicRootPath(),
      serveRoot: '/music',
      serveStaticOptions: {
        // Streaming par plages d'octets (Range) : le navigateur ne charge que
        // l'extrait joue, sans telecharger tout le fichier avant de demarrer.
        acceptRanges: true,
        etag: true,
        lastModified: true,
        // Revalidation (ETag) plutot que retelechargement quand la piste a deja ete chargee.
        cacheControl: true,
        maxAge: '1h',
        index: false,
      },
    }),
    GameModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
