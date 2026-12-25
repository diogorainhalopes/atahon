import { useEffect, useState } from 'react';
import { getChapterDownloadInfo, type ChapterDownloadInfo } from '@utils/downloadPaths';

export function useChapterDownloadInfo(mangaId: number, chapterId: number, done: boolean) {
  const [info, setInfo] = useState<ChapterDownloadInfo | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);

  // Read again when the download finishes: until then there is nothing to measure.
  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      setIsLoading(true);
      try {
        const downloadInfo = await getChapterDownloadInfo(mangaId, chapterId);
        if (isMounted) {
          setInfo(downloadInfo);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    load();

    return () => {
      isMounted = false;
    };
  }, [mangaId, chapterId, done]);

  return { info, isLoading };
}
