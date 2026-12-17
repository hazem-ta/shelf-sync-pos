import { Link } from '@tanstack/react-router';
import { ArrowRight, Construction } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface ModulePlaceholderPageProps {
  title: string;
  description: string;
}

export function ModulePlaceholderPage({ title, description }: ModulePlaceholderPageProps) {
  return (
    <Card className="border-dashed">
      <CardHeader>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Construction className="h-5 w-5" />
          </span>
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <p className="text-sm text-muted-foreground">
          تم تهيئة مسار الشاشة داخل الهيكل الرئيسي للتطبيق وجاهز لاستقبال واجهات وخدمات هذه الوحدة.
        </p>
        <Link to="/" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <ArrowRight className="h-4 w-4" />
          العودة للرئيسية
        </Link>
      </CardContent>
    </Card>
  );
}
